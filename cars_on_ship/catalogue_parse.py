"""Reads the two kinds of page of the provider's Cars catalogue (no Frappe, no network: text in, data out).

- the model page (catalog?mnf_id=..&mdl_id=..): release periods, each with its modifications
- a modification page (catalog-<id>): the specification tables

The pages are plain, regular tables, so a small tolerant reader is enough.
"""

import re
from html.parser import HTMLParser

VOID = {"br", "img", "input", "meta", "link", "hr", "area", "base", "col", "param", "source", "wbr"}
CELLS = {"td", "th"}


class Node:
    def __init__(self, tag, attrs=None, parent=None):
        self.tag = tag
        self.attrs = dict(attrs or [])
        self.parent = parent
        self.children = []  # Node or str

    @property
    def classes(self):
        return (self.attrs.get("class") or "").split()

    def iter(self):
        """Every element below this one, in document order."""
        for c in self.children:
            if isinstance(c, Node):
                yield c
                yield from c.iter()

    def cells(self):
        return [c for c in self.children if isinstance(c, Node) and c.tag in CELLS]

    def has_table(self):
        return any(n.tag == "table" for n in self.iter())

    def text(self):
        parts = []

        def walk(node):
            for c in node.children:
                if isinstance(c, str):
                    parts.append(c)
                elif c.tag == "br":
                    parts.append("\n")
                else:
                    walk(c)

        walk(self)
        lines = [re.sub(r"[ \t\r\f\v ]+", " ", ln).strip() for ln in "".join(parts).split("\n")]
        return " / ".join(ln for ln in lines if ln)


class _Reader(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node("root")
        self.cur = self.root

    def _close_to(self, tags):
        """Closes open elements up to (and including) the nearest of `tags`, but never past a table."""
        n = self.cur
        while n is not self.root and n.tag != "table":
            if n.tag in tags:
                self.cur = n.parent
                return
            n = n.parent

    def handle_starttag(self, tag, attrs):
        if tag == "tr":
            self._close_to({"tr"})
        elif tag in CELLS:
            self._close_to(CELLS)
        node = Node(tag, attrs, self.cur)
        self.cur.children.append(node)
        if tag not in VOID:
            self.cur = node

    def handle_startendtag(self, tag, attrs):
        self.cur.children.append(Node(tag, attrs, self.cur))

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        n = self.cur
        while n is not self.root:
            if n.tag == tag:
                self.cur = n.parent
                return
            n = n.parent

    def handle_data(self, data):
        if self.cur.tag not in ("script", "style"):
            self.cur.children.append(data)


def parse(html_text):
    reader = _Reader()
    reader.feed(html_text)
    return reader.root


def _find(node, tag, cls=None):
    for n in node.iter():
        if n.tag == tag and (cls is None or cls in n.classes):
            return n
    return None


def _first_image(node):
    return _find(node, "img")


def _clean(value):
    return re.sub(r"\s+", " ", value or "").strip()


# ── the model page ───────────────────────────────────────────────────────
def parse_models(html_text):
    """{"make", "model", "releases": [{"period", "photo", "rows": [{id, modification, chassis, chassis_code, engine, drive, gearbox, volume, power, fuel, price}]}]}"""
    root = parse(html_text)
    names = [_clean(n.text()) for n in root.iter() if n.tag == "a" and "nv4" in n.classes]
    # breadcrumb: Catalogue / MAKE / MODEL
    make = names[1] if len(names) > 1 else ""
    model = names[2] if len(names) > 2 else ""

    releases = []
    photo = None
    for n in root.iter():
        if n.tag == "a" and "aj_resize" in n.classes:
            photo = n.attrs.get("href")
        elif n.tag == "td":
            m = re.match(r"^Release\s+(.+)$", _clean(n.text()))
            if m and not n.has_table():
                releases.append({"period": m.group(1).strip(), "photo": photo, "rows": []})
                photo = None
        elif n.tag == "tr" and releases:
            link = _find(n, "a", "aj_cat_link")
            cells = n.cells()
            if not link or len(cells) < 9:
                continue
            m = re.search(r"catalog-(\d+)", link.attrs.get("href", ""))
            if not m:
                continue
            c = [_clean(x.text()) for x in cells]
            chassis = c[1]
            releases[-1]["rows"].append(
                {
                    "id": m.group(1),
                    "modification": _clean(link.text()),
                    "chassis": chassis,
                    "chassis_code": chassis.split("-")[-1].strip().upper(),
                    "engine": c[2],
                    "drive": c[3],
                    "gearbox": c[4],
                    "volume": c[5],
                    "power": c[6],
                    "fuel": c[7],
                    "price": c[8],
                }
            )
    return {"make": make, "model": model, "releases": [r for r in releases if r["rows"]]}


# ── a modification page ──────────────────────────────────────────────────
KINDS = {"exist": "exist", "unknown": "unknown", "option": "option"}


def _value(cell):
    """('exist' | 'unknown' | 'option' | 'text', text)"""
    img = _first_image(cell)
    if img is not None:
        kind = KINDS.get(_clean(img.attrs.get("alt")).lower())
        if kind:
            return kind, ""
    return "text", _clean(cell.text())


def parse_spec(html_text):
    """{"make", "model", "modification", "photos": [url], "sections": [{title, rows: [{label, value, kind}]}], "gear_ratio", "colours"}"""
    root = parse(html_text)
    names = [_clean(n.text()) for n in root.iter() if n.tag == "a" and "nv4" in n.classes]
    last = _find(root, "span", "nv4_1")

    photos = []
    for n in root.iter():
        if n.tag == "a" and "aj_resize" in n.classes and n.attrs.get("href") and n.attrs["href"] not in photos:
            photos.append(n.attrs["href"])

    sections, gear, colours = [], None, []
    cur = None  # the section being filled
    for tr in root.iter():
        if tr.tag != "tr":
            continue
        cells = tr.cells()
        if not cells or any(c.has_table() for c in cells):
            continue  # a layout row that only holds other tables

        if "header_cat" in cells[0].classes:
            cur = {"title": _clean(cells[0].text()), "rows": []}
            if cur["title"] == "Gear ratio":
                gear = {"headers": [], "values": []}
            elif cur["title"] != "Original car colours":
                sections.append(cur)
            continue
        if cur is None:
            continue

        if cur["title"] == "Gear ratio" and gear is not None:
            texts = [_clean(c.text()) for c in cells]
            if not gear["headers"]:
                gear["headers"] = texts
            elif not gear["values"]:
                gear["values"] = texts
        elif cur["title"] == "Original car colours":
            for sw, label in zip(cells[::2], cells[1::2]):
                img = _first_image(sw)
                hex_ = re.search(r"background:\s*(#[0-9a-fA-F]{3,6})", (img.attrs.get("style") if img is not None else "") or "")
                if hex_ and _clean(label.text()):
                    colours.append({"hex": hex_.group(1), "name": _clean(label.text())})
        elif len(cells) >= 2 and _find(cells[0], "span", "cat_st4"):
            kind, text = _value(cells[1])
            cur["rows"].append({"label": _clean(cells[0].text()), "value": text, "kind": kind})
        elif cells and _find(cells[0], "span", "cat_st4"):
            cur["rows"].append({"label": _clean(cells[0].text()), "value": "", "kind": "text"})

    return {
        "make": names[1] if len(names) > 1 else "",
        "model": names[2] if len(names) > 2 else "",
        "modification": _clean(last.text()) if last is not None else "",
        "photos": photos,
        "sections": [s for s in sections if s["rows"]],
        "gear_ratio": gear if gear and gear["headers"] else None,
        "colours": colours,
    }
