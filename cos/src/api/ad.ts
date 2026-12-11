import { getStoredSid, isSessionExpiredResponse, handleSessionExpired } from "./auth";

const BASE_URL = import.meta.env.VITE_API_BASE_URL as string;

export interface FrappeResponse<T> {
  data: T;
}

export interface FrappeMethodResponse<T> {
  message: T;
}

export interface AdDocument extends CreateAdPayload {
  name: string;
  creation: string;
  modified: string;
  docstatus: number;
}

export interface AdDetailRow {
  image: string;
  image_type?: "Interior" | "Exterior";
  /** 1 = the seller chose this photo for the car card. */
  show_on_card?: 0 | 1;
}

export interface AdFeatureRow {
  features: string;
}

export interface CreateAdPayload {
  lot_number: string;
  vin: string;
  bill_of_landing_number?: string;
  booking_number?: string;
  container_number?: string;
  vessel_name?: string;
  voyage_number?: string;
  from_port?: string;
  to_port?: string;
  to_city?: string;
  from_country?: string;
  to_country?: string;
  etd?: string;
  auction_report?: string;
  video?: string;
  user?: string;
  year: string;
  make: string;
  model: string;
  variant: string;
  mileage: number;
  price: number;
  currency?: string;
  colour: string;
  description: string;
  country: string;
  city: string;
  area: string;
  vehicle_status: string;
  eta?: string;
  gearbox?: string;
  engine_size?: string;
  doors?: string;
  seats?: string;
  fuel_type?: string;
  battery_range?: string;
  charging_time?: string;
  engine_power?: string;
  acceleration?: string;
  fuel_consumption?: string;
  co2_emissions?: string;
  tax_per_year?: string;
  drive_type?: string;
  boot_space?: string;
  body_type?: string;
  show_contact_number?: boolean;
  personal_car?: 0 | 1;
  enable_system_chat?: boolean;
  // Must match the Ad doctype fieldnames exactly — Frappe's REST create
  // silently ignores keys that don't match a real field.
  enable_whatsapp_contact?: boolean;
  show_other_contact_information?: boolean;
  vehicle_images?: AdDetailRow[];
  ad_features?: AdFeatureRow[];
}

// ─── Shared Form Data Type ────────────────────────────────────

interface MediaFile {
  file: File;
  type: "image" | "document";
  image_type: "Interior" | "Exterior";
  show_on_card?: boolean;
}

interface AdFormData {
  personalCar?: boolean;
  lotNumber: string;
  vin: string;
  billOfLandingNumber: string;
  bookingNumber: string;
  containerNumber: string;
  vesselName: string;
  voyageNumber: string;
  fromPort: string;
  toPort: string;
  toCity?: string;
  fromCity?: string;
  fromCountry: string;
  toCountry: string;
  etd: string;
  auctionReport: File | null;
  video: File | null;
  carInfo: {
    year: string;
    make: string;
    model: string;
    variant: string;
  };
  mileage: string;
  price: string;
  /** The currency the price is typed in; empty means the poster's own (browser or profile) currency. */
  currency: string;
  exteriorColor: string;
  description: string;
  country: string;
  city: string;
  area: string;
  mediaFiles: MediaFile[];
  vehicleStatus: string;
  eta: string;
  additionalInfo: {
    gearbox: string;
    engineSize: string;
    doors: string;
    seats: string;
    fuelType: string;
    batteryRange: string;
    chargingTime: string;
    enginePower: string;
    acceleration: string;
    fuelConsumption: string;
    co2Emissions: string;
    taxPerYear: string;
    driveType: string;
    bootSpace: string;
    bodyType: string;
  };
  features: string[];
  contactInfo: {
    contactNumber: boolean;
    systemChat: boolean;
    whatsappContact: boolean;
    otherInformation: boolean;
    agreedToTerms: boolean;
  };
}

// ─── CSRF Token Helper ────────────────────────────────────────

const getCsrfToken = (): string => {
  const match = document.cookie.match(/csrftoken=([^;]+)/);
  return match ? match[1] : "fetch";
};

// ─── Get Stored User ──────────────────────────────────────────

const getStoredUser = (): string | null => {
  try {
    const raw = localStorage.getItem("cos-auth");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      state?: { user?: string | { name?: string } };
    };
    const user = parsed?.state?.user;
    if (typeof user === "string") return user;
    if (typeof user === "object" && user?.name) return user.name;
    return null;
  } catch {
    return null;
  }
};

// ─── Friendly error translation ───────────────────────────────
// Converts raw HTTP status codes / Frappe error payloads (which are full
// of things like "FORBIDDEN", "417", or a nested stack trace) into short,
// plain-language messages a non-technical user can actually act on.

// Frappe often nests the real message either directly in `.message`, or
// inside `_server_messages` (a JSON-stringified array of JSON-stringified
// { message } objects). This unwraps either shape if present.
function extractFrappeServerMessage(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  const obj = body as Record<string, unknown>;

  if (typeof obj.message === "string" && obj.message.trim()) {
    return cleanMessage(obj.message);
  }

  if (typeof obj._server_messages === "string") {
    try {
      const messages = JSON.parse(obj._server_messages) as string[];
      const first = JSON.parse(messages[0]) as { message?: string };
      if (first?.message) return cleanMessage(first.message);
    } catch {
      // not parseable — fall through
    }
  }

  return null;
}

// Strips any HTML Frappe sometimes wraps messages in (e.g. "<b>...</b>").
function cleanMessage(msg: string): string {
  return msg.replace(/<[^>]*>/g, "").trim();
}

// Maps an unsuccessful Response to a friendly message. `context` is a short
// phrase describing what was being attempted (e.g. "upload your auction
// report"), used to make the fallback message specific rather than generic.
export async function getFriendlyErrorMessage(res: Response, context: string): Promise<string> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // response body wasn't JSON — status-code mapping below still applies
  }

  if (isSessionExpiredResponse(res.status, body)) {
    handleSessionExpired();
    return "Your session has expired. Please log in again.";
  }

  const serverMessage = extractFrappeServerMessage(body);

  switch (res.status) {
    case 400:
      return serverMessage || `We couldn't ${context} — please check the details and try again.`;
    case 401:
      return "Your session has expired. Please log in again and try again.";
    case 403:
      return "You don't have permission to do that. Please log in again, or contact support if this continues.";
    case 404:
      return "We couldn't find what was needed to complete this. Please refresh the page and try again.";
    case 409:
      return serverMessage || "This appears to already exist. Please check and try again.";
    case 413:
      return "That file is too large. Please upload a smaller file and try again.";
    case 415:
      return "That file type isn't supported. Please upload a different format.";
    case 417:
      // The specific status you've been seeing — Frappe/the reverse proxy
      // often returns this for a file that's too large, an unsupported
      // format, or a session/CSRF mismatch. Since we can't always tell
      // which, this is deliberately actionable rather than technical.
      return "That file couldn't be uploaded. Please double-check its size and format (or try logging in again) and try again.";
    case 429:
      return "You're doing that a bit too fast. Please wait a moment and try again.";
    case 500:
    case 502:
    case 503:
    case 504:
      return "Something went wrong on our end. Please try again in a moment.";
    default:
      return serverMessage || `We couldn't ${context}. Please try again.`;
  }
}

// ─── File Upload Helper ───────────────────────────────────────

export const uploadFile = async (file: File): Promise<string> => {
  const sid = getStoredSid();
  const fd = new FormData();
  fd.append("file", file);
  fd.append("is_private", "0");

  const url = new URL("/api/method/upload_file", BASE_URL);

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: "POST",
      credentials: "include",
      headers: {
        "X-Frappe-CSRF-Token": getCsrfToken(),
        ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
      },
      body: fd,
    });
  } catch {
    throw new Error(
      `We couldn't reach the server to upload "${file.name}". Please check your internet connection and try again.`
    );
  }

  if (!res.ok) {
    const message = await getFriendlyErrorMessage(res, `upload "${file.name}"`);
    throw new Error(message);
  }

  const data = await res.json();
  return data.message.file_url || data.message.name;
};

// ─── Batch File Upload ────────────────────────────────────────

export const uploadMultipleFiles = async (files: File[]): Promise<string[]> => {
  return Promise.all(files.map((file) => uploadFile(file)));
};

// ─── Link Files to Document ───────────────────────────────────
// Best-effort linking step — failures here are logged but not surfaced to
// the user, since the Ad itself has already been created successfully by
// this point; a missed file link isn't something the user can act on.

const linkFilesToDocument = async (
  fileUrls: string[],
  doctype: string,
  docName: string
): Promise<void> => {
  const sid = getStoredSid();

  await Promise.all(
    fileUrls.map(async (fileUrl) => {
      const searchUrl = new URL("/api/resource/File", BASE_URL);
      searchUrl.searchParams.set("filters", JSON.stringify([["file_url", "=", fileUrl]]));
      searchUrl.searchParams.set("fields", JSON.stringify(["name"]));

      const searchRes = await fetch(searchUrl.toString(), {
        method: "GET",
        credentials: "include",
        headers: {
          "X-Frappe-CSRF-Token": getCsrfToken(),
          ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
        },
      });

      const searchData = await searchRes.json();
      const fileName = searchData?.data?.[0]?.name;

      if (!fileName) {
        console.warn(`Could not find File record for URL: ${fileUrl}`);
        return;
      }

      const updateUrl = new URL(`/api/resource/File/${fileName}`, BASE_URL);

      await fetch(updateUrl.toString(), {
        method: "PUT",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
          "X-Frappe-CSRF-Token": getCsrfToken(),
          ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
        },
        body: JSON.stringify({
          attached_to_doctype: doctype,
          attached_to_name: docName,
        }),
      });
    })
  );
};

// ─── Create Ad Record ─────────────────────────────────────────

export const createAd = async (payload: CreateAdPayload): Promise<AdDocument> => {
  const sid = getStoredSid();
  const url = new URL("/api/resource/Ad", BASE_URL);

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-Frappe-CSRF-Token": getCsrfToken(),
        ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error(
      "We couldn't reach the server to save your listing. Please check your internet connection and try again."
    );
  }

  if (!res.ok) {
    const message = await getFriendlyErrorMessage(res, "save your listing");
    throw new Error(message);
  }

  const data = await res.json();
  return data.data;
};

// ─── Submit Ad Record ─────────────────────────────────────────

export const submitAd = async (adName: string): Promise<AdDocument> => {
  const sid = getStoredSid();
  const url = new URL("/api/method/frappe.client.submit", BASE_URL);

  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-Frappe-CSRF-Token": getCsrfToken(),
        ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
      },
      body: JSON.stringify({ doc: { doctype: "Ad", name: adName } }),
    });
  } catch {
    throw new Error(
      "We couldn't reach the server to submit your listing. Please check your internet connection and try again."
    );
  }

  if (!res.ok) {
    const message = await getFriendlyErrorMessage(res, "submit your listing");
    throw new Error(message);
  }

  const data = await res.json();
  return data.message;
};

// The Ad fields that come straight from the form (the same for creating and
// for editing an ad).
const buildAdFields = (formData: AdFormData) => ({
    lot_number: formData.lotNumber,
    vin: formData.vin,
    bill_of_landing_number: formData.billOfLandingNumber || undefined,
    booking_number: formData.bookingNumber || undefined,
    container_number: formData.containerNumber || undefined,
    vessel_name: formData.vesselName || undefined,
    voyage_number: formData.voyageNumber || undefined,
    from_port: formData.fromPort || undefined,
    to_port: formData.toPort || undefined,
    // a city belongs to its country: both are cleared together on the form, so an empty value clears it here too
    from_city: formData.fromCity || '',
    to_city: formData.toCity || '',
    from_country: formData.fromCountry || undefined,
    to_country: formData.toCountry || undefined,
    etd: formData.etd || undefined,
    year: formData.carInfo.year,
    make: formData.carInfo.make,
    model: formData.carInfo.model,
    variant: formData.carInfo.variant,
    mileage: parseInt(formData.mileage) || 0,
    price: parseInt(formData.price) || 0,
    currency: formData.currency || 'PKR',
    colour: formData.exteriorColor,
    description: formData.description,
    country: formData.country,
    city: formData.city,
    area: formData.area,
    vehicle_status: formData.vehicleStatus,
    eta: formData.eta || undefined,
    gearbox: formData.additionalInfo.gearbox || undefined,
    doors: formData.additionalInfo.doors || undefined,
    seats: formData.additionalInfo.seats || undefined,
    fuel_type: formData.additionalInfo.fuelType || undefined,
    battery_range: formData.additionalInfo.batteryRange || undefined,
    charging_time: formData.additionalInfo.chargingTime || undefined,
    engine_power: formData.additionalInfo.enginePower || undefined,
    acceleration: formData.additionalInfo.acceleration || undefined,
    fuel_consumption: formData.additionalInfo.fuelConsumption || undefined,
    co2_emissions: formData.additionalInfo.co2Emissions || undefined,
    tax_per_year: formData.additionalInfo.taxPerYear || undefined,
    drive_type: formData.additionalInfo.driveType || undefined,
    boot_space: formData.additionalInfo.bootSpace || undefined,
    body_type: formData.additionalInfo.bodyType || undefined,
    show_contact_number: formData.contactInfo.contactNumber,
    personal_car: (formData.personalCar ? 1 : 0) as 0 | 1,
    enable_system_chat: formData.contactInfo.systemChat,
    enable_whatsapp_contact: formData.contactInfo.whatsappContact,
    show_other_contact_information: formData.contactInfo.otherInformation,
});

// ─── Complete Flow ────────────────────────────────────────────

export const submitAdWithFiles = async (formData: AdFormData): Promise<AdDocument> => {
  try {
    // Step 1: Upload image files, preserving their image_type metadata
    const imageMediaFiles = formData.mediaFiles.filter((m) => m.type === "image");

    let uploadedImages: string[] = [];
    let auctionReportPath: string | undefined;
    let videoPath: string | undefined;

    if (imageMediaFiles.length > 0) {
      uploadedImages = await uploadMultipleFiles(imageMediaFiles.map((m) => m.file));
    }

    if (formData.auctionReport) {
      auctionReportPath = await uploadFile(formData.auctionReport);
    }

    if (formData.video) {
      videoPath = await uploadFile(formData.video);
    }

    // Step 2: Build child table rows — zip uploaded paths with their image_type
    const adDetail: AdDetailRow[] = uploadedImages.map((imagePath, idx) => ({
      image: imagePath,
      image_type: imageMediaFiles[idx]?.image_type,
      show_on_card: imageMediaFiles[idx]?.show_on_card ? 1 : 0,
    }));

    const adFeatures: AdFeatureRow[] = formData.features.map((features) => ({
      features,
    }));

    // Step 3: Create Ad record (child table rows included in payload)
    const payload: CreateAdPayload = {
      ...buildAdFields(formData),
      auction_report: auctionReportPath,
      video: videoPath,
      user: getStoredUser() || undefined,
      vehicle_images: adDetail,
      ad_features: adFeatures,
    };

    const createdAd = await createAd(payload);

    // Step 4: Link uploaded files to the created Ad in Frappe's file system
    const allFileUrls = [
      ...uploadedImages,
      ...(auctionReportPath ? [auctionReportPath] : []),
      ...(videoPath ? [videoPath] : []),
    ];

    if (allFileUrls.length > 0) {
      await linkFilesToDocument(allFileUrls, "Ad", createdAd.name);
    }

    return createdAd;
  } catch (error) {
    console.error("Error submitting Ad:", error);
    // Re-throw as-is: by this point every thrown error (from uploadFile,
    // createAd, submitAd) is already a friendly, user-facing message —
    // nothing technical needs to be stripped or rewrapped here.
    throw error;
  }
};
// ─── Edit an existing Ad ──────────────────────────────────────

// The full Ad document (child tables included) for pre-filling the form.
export const fetchAdForEdit = async (adName: string): Promise<Record<string, unknown> & { name: string }> => {
  const sid = getStoredSid();
  const url = new URL(`/api/resource/Ad/${encodeURIComponent(adName)}`, BASE_URL);
  const res = await fetch(url.toString(), {
    method: "GET",
    credentials: "include",
    headers: {
      "X-Frappe-CSRF-Token": getCsrfToken(),
      ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
    },
  });
  if (!res.ok) throw new Error("We couldn't load this ad for editing.");
  return (await res.json()).data;
};

// Saves the form onto the SAME ad (no new record). `existingImages` are the
// photos already on the ad that the seller kept; new files are uploaded and
// added after them. A new video / auction report replaces the old one; if none
// is chosen the old one stays.
export const updateAdWithFiles = async (
  adName: string,
  formData: AdFormData,
  existingImages: AdDetailRow[]
): Promise<AdDocument> => {
  const imageMediaFiles = formData.mediaFiles.filter((m) => m.type === "image");

  let uploadedImages: string[] = [];
  let auctionReportPath: string | undefined;
  let videoPath: string | undefined;

  if (imageMediaFiles.length > 0) {
    uploadedImages = await uploadMultipleFiles(imageMediaFiles.map((m) => m.file));
  }
  if (formData.auctionReport) auctionReportPath = await uploadFile(formData.auctionReport);
  if (formData.video) videoPath = await uploadFile(formData.video);

  const newRows: AdDetailRow[] = uploadedImages.map((imagePath, idx) => ({
    image: imagePath,
    image_type: imageMediaFiles[idx]?.image_type,
    show_on_card: imageMediaFiles[idx]?.show_on_card ? 1 : 0,
  }));

  // Fields the seller emptied are cleared, not skipped.
  const fields = Object.fromEntries(
    Object.entries(buildAdFields(formData)).map(([k, v]) => [k, v === undefined ? null : v])
  );

  const body = {
    ...fields,
    ...(auctionReportPath ? { auction_report: auctionReportPath } : {}),
    ...(videoPath ? { video: videoPath } : {}),
    vehicle_images: [...existingImages, ...newRows],
    ad_features: formData.features.map((features) => ({ features })),
  };

  const sid = getStoredSid();
  const url = new URL(`/api/resource/Ad/${encodeURIComponent(adName)}`, BASE_URL);
  let res: Response;
  try {
    res = await fetch(url.toString(), {
      method: "PUT",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "X-Frappe-CSRF-Token": getCsrfToken(),
        ...(sid ? { "X-Frappe-Session-Id": sid } : {}),
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("We couldn't reach the server to save your changes. Please check your internet connection and try again.");
  }
  if (!res.ok) {
    throw new Error(await getFriendlyErrorMessage(res, "save your changes"));
  }

  const updated = (await res.json()).data as AdDocument;

  const newFiles = [
    ...uploadedImages,
    ...(auctionReportPath ? [auctionReportPath] : []),
    ...(videoPath ? [videoPath] : []),
  ];
  if (newFiles.length > 0) await linkFilesToDocument(newFiles, "Ad", adName);

  return updated;
};
