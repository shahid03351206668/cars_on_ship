"""Questions about a vehicle (public Q&A on an ad).

A logged-in buyer asks a question on an ad, the seller answers it from the
Enquiries page, and everyone (guests included) reads the questions and answers
on the ad page. Plain APIs + the existing notification socket: the seller is
told live when a question arrives and the asker when it is answered, while the
public list simply re-reads from the server.

Doctype used (create it from the field list):
  Ad Question   ad, asker, seller, question, answer, answered_by, answered_on
"""

import json

import frappe
from frappe.utils import cint, get_datetime, now_datetime, strip_html

from cars_on_ship.cos_notify import _display_name, notify

MAX_QUESTION_LENGTH = 300
MAX_ANSWER_LENGTH = 1000
MAX_OPEN_QUESTIONS = 3  # unanswered questions one person may have on one ad
PAGE_SIZE = 5


def _args() -> dict:
    try:
        return frappe._dict(json.loads(frappe.request.data))
    except Exception:
        return frappe._dict(frappe.form_dict)


def _login() -> str:
    user = frappe.session.user
    if not user or user == "Guest":
        frappe.throw("Please log in to continue", frappe.PermissionError)
    return user


def _clean(text, limit: int) -> str:
    text = strip_html(str(text or "")).strip()
    if len(text) > limit:
        frappe.throw(f"Please keep it under {limit} characters", frappe.ValidationError)
    return text


def _answered_within(asked, answered) -> str:
    """'within 1 hour' / 'within 3 days' ... from the gap between the two."""
    seconds = max((get_datetime(answered) - get_datetime(asked)).total_seconds(), 0)
    for size, unit in ((7 * 86400, "week"), (86400, "day"), (3600, "hour"), (60, "minute")):
        if seconds >= size:
            n = int(seconds // size)
            return f"within {n} {unit}{'s' if n != 1 else ''}"
    return "within a minute"


# ── asking / answering ───────────────────────────────────────────────────

@frappe.whitelist()
def ask_question():
    user = _login()
    args = _args()
    ad_name = args.get("ad")
    question = _clean(args.get("question"), MAX_QUESTION_LENGTH)
    if not ad_name or not question:
        frappe.throw("A question is required", frappe.ValidationError)

    ad = frappe.db.get_value("Ad", ad_name, ["user", "status", "make", "model", "year"], as_dict=True)
    if not ad or ad.status == "Deactive":
        frappe.throw("This ad is no longer available", frappe.ValidationError)
    if ad.user == user:
        frappe.throw("You can't ask a question on your own ad", frappe.ValidationError)

    open_count = frappe.db.count(
        "Ad Question", {"ad": ad_name, "asker": user, "answer": ["in", ["", None]]}
    )
    if open_count >= MAX_OPEN_QUESTIONS:
        frappe.throw(
            "You already have questions waiting for an answer on this car",
            frappe.ValidationError,
        )

    doc = frappe.get_doc({
        "doctype": "Ad Question",
        "ad": ad_name,
        "asker": user,
        "seller": ad.user,
        "question": question,
    }).insert(ignore_permissions=True)

    car = " ".join(str(x) for x in (ad.year, ad.make, ad.model) if x)
    notify(
        ad.user,
        "question_asked",
        "New question on your car",
        f"{car}: {question[:120]}",
        link="/seller/enquiries",
        actor=user,
        reference_doctype="Ad Question",
        reference_name=doc.name,
    )
    frappe.db.commit()
    return {"name": doc.name}


@frappe.whitelist()
def answer_question():
    user = _login()
    args = _args()
    name = args.get("name")
    answer = _clean(args.get("answer"), MAX_ANSWER_LENGTH)
    if not name or not answer:
        frappe.throw("An answer is required", frappe.ValidationError)

    row = frappe.db.get_value("Ad Question", name, ["seller", "asker", "ad"], as_dict=True)
    if not row:
        frappe.throw("Question not found", frappe.DoesNotExistError)
    if row.seller != user:
        frappe.throw("Only the seller can answer this question", frappe.PermissionError)

    frappe.db.set_value(
        "Ad Question",
        name,
        {"answer": answer, "answered_by": user, "answered_on": now_datetime()},
    )

    notify(
        row.asker,
        "question_answered",
        f"{_display_name(user)} answered your question",
        answer[:120],
        link=f"/cars/{row.ad}",
        actor=user,
        reference_doctype="Ad Question",
        reference_name=name,
    )
    frappe.db.commit()
    return {"success": True}


# ── reading ──────────────────────────────────────────────────────────────

@frappe.whitelist(allow_guest=True)
def get_ad_questions(ad=None, page=1):
    """Public: one page of an ad's questions (newest first) with answers."""
    ad = ad or _args().get("ad")
    if not ad:
        frappe.throw("ad is required")

    page = max(cint(page), 1)
    total = frappe.db.count("Ad Question", {"ad": ad})
    rows = frappe.get_all(
        "Ad Question",
        filters={"ad": ad},
        fields=["name", "asker", "question", "answer", "answered_by", "answered_on", "creation"],
        order_by="creation desc",
        limit_start=(page - 1) * PAGE_SIZE,
        limit_page_length=PAGE_SIZE,
    )

    names = {}
    for user in {r.asker for r in rows} | {r.answered_by for r in rows if r.answered_by}:
        names[user] = _display_name(user)

    items = []
    for r in rows:
        items.append({
            "name": r.name,
            "question": r.question,
            "asker_name": names.get(r.asker) or "Buyer",
            "asked_on": str(r.creation),
            "answer": r.answer or None,
            "answered_by_name": names.get(r.answered_by) if r.answered_by else None,
            "answered_within": (
                _answered_within(r.creation, r.answered_on) if r.answer and r.answered_on else None
            ),
        })

    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": PAGE_SIZE,
        "pages": max((total + PAGE_SIZE - 1) // PAGE_SIZE, 1),
    }


@frappe.whitelist()
def get_seller_enquiries(status="all"):
    """The seller's inbox: questions on their ads, unanswered first."""
    user = _login()
    status = status or _args().get("status") or "all"

    conditions = "q.seller = %(user)s"
    if status == "unanswered":
        conditions += " AND IFNULL(q.answer, '') = ''"
    elif status == "answered":
        conditions += " AND IFNULL(q.answer, '') != ''"

    rows = frappe.db.sql(
        f"""
        SELECT q.name, q.ad, q.question, q.answer, q.answered_on, q.creation,
               q.asker, a.make, a.model, a.year, a.price
        FROM `tabAd Question` q
        JOIN `tabAd` a ON a.name = q.ad
        WHERE {conditions}
        ORDER BY (IFNULL(q.answer, '') != '') ASC, q.creation DESC
        LIMIT 200
        """,
        {"user": user},
        as_dict=True,
    )

    images = {}
    for ad in {r.ad for r in rows}:
        picked = None
        for img in frappe.get_all(
            "Ad detail",
            filters={"parent": ad, "parenttype": "Ad"},
            fields=["image", "image_type"],
            order_by="idx asc",
        ):
            if not img.image:
                continue
            if img.image_type == "Exterior":
                picked = img.image
                break
            picked = picked or img.image
        images[ad] = picked

    for r in rows:
        r["image"] = images.get(r.ad)
        r["asker_name"] = _display_name(r.asker)
        r["creation"] = str(r.creation)
        r["answered_on"] = str(r.answered_on) if r.answered_on else None
    return rows
