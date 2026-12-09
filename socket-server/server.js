const { Server } = require("socket.io");
const http = require("http");
const https = require("https");

const PORT = process.env.PORT || 3001;
const SOCKET_SECRET = process.env.SOCKET_SECRET || "dev-secret";

// Where Frappe answers locally, and which site it should treat the request as
// (bench serves several sites from one port, picked by the Host header).
const FRAPPE_URL = process.env.FRAPPE_URL || "http://127.0.0.1:8000";
const FRAPPE_SITE = process.env.FRAPPE_SITE || "carsonship.com";

// Browsers allowed to open a socket. Override with ALLOWED_ORIGINS=a,b in .env.
const ALLOWED_ORIGINS = (
  process.env.ALLOWED_ORIGINS || "https://carsonship.com,https://www.carsonship.com"
)
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const userRoom = (user) => `user:${user}`;

// ── Who owns this Frappe session? ───────────────────────────────────────
// Asks Frappe itself (frappe.auth.get_logged_user), so the socket never trusts
// an email sent by the browser — only a session id Frappe recognises.
const sessionCache = new Map(); // sid -> { user, expires }
const CACHE_OK_MS = 60 * 1000;
const CACHE_BAD_MS = 10 * 1000;

function fetchLoggedUser(sid) {
  return new Promise((resolve) => {
    const url = new URL("/api/method/frappe.auth.get_logged_user", FRAPPE_URL);
    const client = url.protocol === "https:" ? https : http;

    const req = client.get(
      url,
      {
        headers: {
          Cookie: `sid=${encodeURIComponent(sid)}`,
          Host: FRAPPE_SITE,
          Accept: "application/json",
        },
        timeout: 3000,
      },
      (res) => {
        let body = "";
        res.on("data", (chunk) => (body += chunk));
        res.on("end", () => {
          try {
            const user = JSON.parse(body).message;
            resolve(typeof user === "string" && user !== "Guest" ? user : null);
          } catch {
            resolve(null);
          }
        });
      }
    );
    req.on("timeout", () => req.destroy());
    req.on("error", (err) => {
      console.error(`[AUTH] cannot reach Frappe at ${FRAPPE_URL}: ${err.message}`);
      resolve(null);
    });
  });
}

async function getLoggedUser(sid) {
  const hit = sessionCache.get(sid);
  if (hit && hit.expires > Date.now()) return hit.user;

  const user = await fetchLoggedUser(sid);
  sessionCache.set(sid, { user, expires: Date.now() + (user ? CACHE_OK_MS : CACHE_BAD_MS) });

  if (sessionCache.size > 5000) {
    const now = Date.now();
    for (const [key, value] of sessionCache) if (value.expires < now) sessionCache.delete(key);
  }
  return user;
}

// ── HTTP: /health and /emit (called by Frappe only, never exposed by nginx) ──
const server = http.createServer((req, res) => {
  // Anything under the socket.io path is NOT ours to answer — let
  // socket.io's own request listener (attached below via `new Server(server, ...)`)
  // handle it. Without this check, this callback (registered first) would
  // always intercept and end the response before socket.io's listener
  // ever got a turn, which is exactly what was breaking every handshake.
  if (req.url.startsWith("/cos-socket/")) {
    return;
  }

  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok", timestamp: new Date().toISOString() }));
    return;
  }

  if (req.method === "POST" && req.url === "/emit") {
    let body = "";

    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1024 * 1024) {
        req.destroy();
      }
    });

    req.on("end", () => {
      try {
        const payload = JSON.parse(body);

        if (payload.secret !== SOCKET_SECRET) {
          res.writeHead(401, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Unauthorized" }));
          return;
        }

        // One event ({event, data, to}) or a batch ({events: [...]}), so a
        // notification for 500 followers is one request, not 500.
        const items = Array.isArray(payload.events)
          ? payload.events
          : [{ event: payload.event, data: payload.data, to: payload.to }];

        const valid = items.filter(
          (i) => i && typeof i.event === "string" && i.data && typeof i.data === "object"
        );
        if (valid.length === 0 || valid.length !== items.length) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: "Invalid payload" }));
          return;
        }

        let delivered = 0;
        for (const { event, data, to } of valid) {
          if (to === undefined || to === null) {
            // No recipient given: old behaviour, everyone connected.
            io.emit(event, data);
            delivered += io.sockets.sockets.size;
            continue;
          }

          const rooms = (Array.isArray(to) ? to : [to])
            .filter((u) => typeof u === "string" && u)
            .map(userRoom);
          if (rooms.length === 0) continue;

          io.to(rooms).emit(event, data);
          for (const room of rooms) delivered += io.sockets.adapter.rooms.get(room)?.size || 0;
        }

        console.log(`[EMIT] ${valid.length} event(s), delivered to ${delivered} socket(s)${delivered === 0 ? " — nobody connected for those users" : ""}`);

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, events: valid.length, delivered }));
      } catch (err) {
        console.error("[ERROR] Parse failed:", err.message);
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Invalid JSON" }));
      }
    });

    return;
  }

  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("Socket.io server running");
});

const io = new Server(server, {
  path: "/cos-socket/",
  cors: {
    origin: ALLOWED_ORIGINS,
    methods: ["GET", "POST"],
  },
});

// A browser that sends a session id must prove it (Frappe confirms the user).
// One with no session id is let in without a room — it just won't receive
// anything addressed to a person, which keeps older cached pages harmless.
io.use(async (socket, next) => {
  const sid = socket.handshake.auth && socket.handshake.auth.sid;
  if (!sid) return next();

  const user = await getLoggedUser(String(sid));
  if (!user) {
    console.warn("[AUTH] refused: Frappe did not recognise that session id (logged out, or FRAPPE_URL / FRAPPE_SITE is wrong)");
    return next(new Error("unauthorized"));
  }

  socket.data.user = user;
  next();
});

io.on("connection", (socket) => {
  const user = socket.data.user;
  if (user) socket.join(userRoom(user));

  console.log(`[CONNECT] ${socket.id}${user ? ` (room user:${user})` : " (anonymous)"}`);

  socket.on("disconnect", () => {
    console.log(`[DISCONNECT] ${socket.id}`);
  });
});

server.listen(PORT, () => {
  console.log(`Socket.io server on port ${PORT}`);
});
