import { useQueryClient } from "@tanstack/react-query"
import toast from "react-hot-toast"
import { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { ChevronDown, X, Check, Car, Loader2, ChevronLeft, PowerOff } from "lucide-react";

import { getMakes, getModels, getVariants, getYears, getColours } from "../../api/frappe-rest-api";
import { type Make, type Model, type Variant, type Year, type Colour } from "../../api/vehicles"
import {
  getConditions,
  getSteeringOptions,
  getDeliveryTimelines,
  getSalesUsers,
  getRequestCars,
  getRequestCarDetail,
  getSessionUser,
  deactivateRequestCar,
  submitRequestCar,
  type Condition,
  type Steering,
  type ExpectedDeliveryTimeline,
  type SellerProfile,
  type RequestCarRecord,
} from "../../api/request";
import { getOrCreateChatRoomWithSeller, sendMessage } from "../../api/useChat";

// ─── useApi hook ──────────────────────────────────────────────────────────────

function useApi<T>(fn: (() => Promise<T>) | null, deps: unknown[] = []): { data: T | null; loading: boolean } {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    if (!fn) { setData(null); return; }
    let cancelled = false;
    setLoading(true);
    fn().then((r) => { if (!cancelled) setData(r); }).catch(() => {}).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { data, loading };
}

// ─── SelectField ──────────────────────────────────────────────────────────────

interface SelectOption { value: string; label: string }

function SelectField({ label, value, onChange, placeholder, options, disabled, loading }: {
  label?: string; value: string; onChange: (v: string) => void;
  placeholder: string; options: SelectOption[]; disabled?: boolean; loading?: boolean;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const filtered = options.filter((o) => o.label.toLowerCase().includes(search.toLowerCase()));
  const selectedLabel = options.find((o) => o.value === value)?.label || "";

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setIsOpen(false);
    };
    if (isOpen) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [isOpen]);

  useEffect(() => { if (isOpen && inputRef.current) inputRef.current.focus(); }, [isOpen]);

  return (
    <div className="flex-1 min-w-0" ref={containerRef}>
      {label && <p className="mb-1.5 text-sm sm:text-md font-medium text-gray-900">{label}</p>}
      <div className="relative">
        <button
          type="button"
          onClick={() => !disabled && !loading && setIsOpen((p) => !p)}
          disabled={disabled || loading}
          className="w-full text-left bg-white border border-gray-400 text-sm sm:text-md rounded-lg px-3 py-2.5 focus:outline-none focus:ring-2 focus:ring-[#FC7844]/30 focus:border-[#FC7844] disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center justify-between"
        >
          <span className={`truncate ${selectedLabel ? "text-gray-900" : "text-gray-600"}`}>
            {loading ? "Loading..." : selectedLabel || placeholder}
          </span>
          <div className="flex items-center gap-1 shrink-0 ml-2">
            {value && !disabled && (
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onChange(""); setSearch(""); }}
                className="text-gray-400 hover:text-gray-600 p-0.5"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <ChevronDown className={`w-3.5 h-3.5 text-gray-700 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`} />
          </div>
        </button>
        {isOpen && (
          <div className="absolute left-0 right-0 z-50 mt-1 bg-white border border-gray-400 rounded-lg shadow-xl top-full max-h-52 flex flex-col">
            <div className="p-2 border-b border-gray-200 shrink-0">
              <input
                ref={inputRef}
                type="text"
                placeholder="Search..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full px-3 py-1.5 text-sm sm:text-md text-gray-900 border border-gray-400 rounded-md focus:outline-none focus:ring-1 focus:ring-[#FC7844]"
              />
            </div>
            <div className="overflow-y-auto flex-1 min-h-0">
              {filtered.length === 0
                ? <div className="p-3 text-sm sm:text-md text-center text-gray-500">No results</div>
                : filtered.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => { onChange(opt.value); setIsOpen(false); setSearch(""); }}
                    className={`w-full text-left px-3 py-2 text-sm sm:text-md transition-colors ${value === opt.value ? "bg-orange-50 text-[#FC7844] font-medium" : "text-gray-900 hover:bg-gray-50"}`}
                  >
                    {opt.label}
                  </button>
                ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Step Indicator ───────────────────────────────────────────────────────────

const STEPS = ["Car Information", "Select Importer", "Budget & Timeline", "Additional Notes"];

function StepIndicator({ current }: { current: number }) {
  return (
    <div className="flex items-center justify-between px-1 sm:px-2 py-3 sm:py-4">
      {STEPS.map((label, i) => {
        const stepNum = i + 1;
        const done = stepNum < current;
        const active = stepNum === current;

        return (
          <div key={i} className="flex items-center flex-1 last:flex-none">
            <div className="flex flex-col items-center gap-1">
              <div className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-xs sm:text-md font-semibold border-2 transition-all duration-300 ${done ? "bg-[#F0652E] border-[#F0652E] text-white" : active ? "border-[#F0652E] bg-white text-[#F0652E]" : "border-black text-black bg-white"}`}>
                {done ? <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : stepNum}
              </div>
              <span className="hidden xs:block text-[8px] sm:text-[9px] font-medium text-center leading-tight max-w-[44px] sm:max-w-[56px] text-black">
                {label}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <div className={`flex-1 h-0.5 mx-1 mb-3 sm:mb-4 transition-all duration-300 ${done ? "bg-[#F0652E]" : "bg-gray-200"}`} />
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── Confirm Dialog ───────────────────────────────────────────────────────────

function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  onConfirm,
  onCancel,
  variant = "warning",
}: {
  open: boolean
  title: string
  description: string
  confirmLabel?: string
  cancelLabel?: string
  onConfirm: () => void
  onCancel: () => void
  variant?: "danger" | "warning"
}) {
  if (!open) return null

  const accentColor = variant === "danger" ? "bg-red-500" : "bg-orange-500"
  const iconBg = variant === "danger" ? "bg-red-50" : "bg-orange-50"
  const iconColor = variant === "danger" ? "text-red-500" : "text-orange-500"
  const confirmStyles = variant === "danger"
    ? "bg-red-500 hover:bg-red-600 text-white"
    : "bg-orange-500 hover:bg-orange-600 text-white"

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/50 backdrop-blur-sm"
        onClick={onCancel}
      />
      {/* Dialog */}
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-sm mx-auto overflow-hidden">
        {/* Top accent bar */}
        <div className={`h-1 w-full ${accentColor}`} />

        <div className="p-5 sm:p-6">
          {/* Icon */}
          <div className={`w-11 h-11 sm:w-12 sm:h-12 rounded-full flex items-center justify-center mb-4 mx-auto ${iconBg}`}>
            <PowerOff className={`w-5 h-5 sm:w-6 sm:h-6 ${iconColor}`} />
          </div>
          {/* Text */}
          <h2 className="text-base sm:text-lg font-bold text-gray-900 text-center mb-2">{title}</h2>
          <p className="text-sm sm:text-md text-gray-500 text-center leading-relaxed">{description}</p>
        </div>

        {/* Actions */}
        <div className="flex gap-3 px-5 sm:px-6 pb-5 sm:pb-6">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 px-3 sm:px-4 py-2.5 rounded-xl border-2 border-gray-200 text-sm sm:text-md font-semibold text-gray-600 hover:bg-gray-50 transition-colors"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`flex-1 px-3 sm:px-4 py-2.5 rounded-xl text-sm sm:text-md font-semibold transition-colors ${confirmStyles}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Request Card ─────────────────────────────────────────────────────────────

function RequestCard({
  record,
  onDeactivate,
  deactivating,
}: {
  record: RequestCarRecord
  onDeactivate: () => void
  deactivating: boolean
}) {
  const title =
    [record.make, record.model, record.variant].filter(Boolean).join(" - ").toUpperCase() ||
    "CAR REQUEST";
  const subtitle = [
    record.condition,
    [record.from_year, record.to_year].filter(Boolean).join(" – ") || undefined,
    record.colour ? `(${record.colour})` : undefined,
  ].filter(Boolean).join(" / ");

  const isDeactivated = record.status === "Deactivate";

  return (
    <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden h-full">
      <div className="p-4">
        <div className="flex items-start justify-between gap-2 mb-1">
          <div className="flex-1 min-w-0">
            <h3 className="font-bold text-gray-900 text-sm sm:text-md leading-snug break-words">{title}</h3>
            {isDeactivated && (
              <span className="inline-block mt-1 text-[10px] font-semibold text-red-500 bg-red-50 px-2 py-0.5 rounded-full">
                Deactivated
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onDeactivate}
            disabled={deactivating || isDeactivated}
            title={isDeactivated ? "Already deactivated" : "Deactivate request"}
            className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-orange-500 hover:bg-orange-50 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {deactivating
              ? <Loader2 className="w-4 h-4 animate-spin" />
              : <PowerOff className="w-4 h-4" />
            }
          </button>
        </div>

        {subtitle && <p className="text-sm sm:text-md text-gray-500 mb-3 break-words">{subtitle}</p>}

        <div className="space-y-1.5 text-sm sm:text-md">
          {record.steering && (
            <div className="flex flex-wrap gap-2">
              <span className="text-gray-500">Steering:</span>
              <span className="font-medium text-gray-800">{record.steering}</span>
            </div>
          )}
          {record.mileage != null && (
            <div className="flex flex-wrap gap-2">
              <span className="text-gray-500">Mileage:</span>
              <span className="font-medium text-gray-800">
                {Number(record.mileage).toLocaleString()} km
              </span>
            </div>
          )}
          {record.expected_delivery_timeline && (
            <div className="flex flex-wrap gap-2">
              <span className="text-gray-500">Expected Delivery:</span>
              <span className="font-medium text-gray-800">{record.expected_delivery_timeline}</span>
            </div>
          )}
          {(record.from_budget || record.to_budget) && (
            <div className="flex flex-wrap gap-2">
              <span className="text-gray-500">Budget:</span>
              <span className="font-semibold text-[#FC7844]">
                {record.from_budget ? `PKR ${Number(record.from_budget).toLocaleString()}` : ""}
                {record.from_budget && record.to_budget ? " — " : ""}
                {record.to_budget ? `PKR ${Number(record.to_budget).toLocaleString()}` : ""}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

// "All importers" is the default: the request goes out to every importer
// (an empty importer list), unless the buyer picks one specific importer.
const ALL_IMPORTERS = "all";

export default function RequestCarPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  
  const [submitError, setSubmitError] = useState<string | null>(null);

  // ── Existing requests ──────────────────────────────────────────────────────
  const [sessionUser, setSessionUser] = useState<string>("");
  const [requests, setRequests] = useState<RequestCarRecord[]>([]);
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [deactivatingId, setDeactivatingId] = useState<string | null>(null);

  // ── Confirm dialog ─────────────────────────────────────────────────────────
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingDeactivateId, setPendingDeactivateId] = useState<string | null>(null);

  useEffect(() => {
    setSessionUser(getSessionUser());
    setRequestsLoading(true);
    getRequestCars()
      .then(setRequests)
      .catch(() => setRequests([]))
      .finally(() => setRequestsLoading(false));
  }, []);

  const handleDeactivateClick = (name: string) => {
    setPendingDeactivateId(name);
    setConfirmOpen(true);
  };

  const handleDeactivateConfirm = async () => {
    if (!pendingDeactivateId) return;
    setConfirmOpen(false);
    setDeactivatingId(pendingDeactivateId);
    try {
      await deactivateRequestCar(pendingDeactivateId);
      setRequests((prev) =>
        prev.map((r) => (r.name === pendingDeactivateId ? { ...r, status: "Deactivate" } : r))
      );
      queryClient.invalidateQueries({ queryKey: ["requestedCarsCount"] });

      // Let every importer this request went to know it's no longer
      // active, same message-with-details pattern as the create flow.
      // The already-loaded `requests` list rows never actually have
      // importer_from populated — Frappe's list endpoint (used by
      // getRequestCars) doesn't hydrate child tables even when you name
      // them in `fields`, only a single-document fetch does — so this
      // re-fetches the full record here instead of trusting the list
      // state (that was the actual bug: the notify block below always
      // saw an empty importer list and silently no-op'd).
      try {
        const record = await getRequestCarDetail(pendingDeactivateId);

        // "Administrator" (team requests) is skipped — that's not a real
        // seller with a chat identity to message.
        const importers = (record.importer_from ?? []).filter(
          (i) => i.user && i.user !== "Administrator"
        );
        if (importers.length > 0) {
          const carSummary = [record.make, record.model, record.variant].filter(Boolean).join(" ") || "a car";
          const yearRange = [record.from_year, record.to_year].filter(Boolean).join("–");
          const budgetRange = record.from_budget || record.to_budget
            ? `PKR ${record.from_budget || "0"}${record.to_budget ? ` - PKR ${record.to_budget}` : "+"}`
            : null;
          const summary = [
            `Request deactivated: ${carSummary}${yearRange ? ` (${yearRange})` : ""}`,
            budgetRange ? `Budget: ${budgetRange}` : null,
            "This request is no longer active — no further action is needed.",
          ].filter(Boolean).join("\n");

          // Message every importer this request went to, but only
          // redirect to the FIRST one's conversation — there's usually
          // just one anyway now that "send to all importers" is gone
          // (see the request-creation flow above); a legacy multi-
          // importer request just lands on whichever thread was
          // messaged first.
          let firstRoom: { roomId: string; sellerUser: string } | null = null;
          for (const importer of importers) {
            try {
              const roomId = await getOrCreateChatRoomWithSeller(importer.user);
              await sendMessage(roomId, summary);
              if (!firstRoom) firstRoom = { roomId, sellerUser: importer.user };
            } catch (err) {
              console.error("Failed to notify importer about deactivated request:", err);
            }
          }

          if (firstRoom) {
            navigate(`/buyer/messages?room=${firstRoom.roomId}&seller=${encodeURIComponent(firstRoom.sellerUser)}`);
            return;
          }
        }
      } catch (err) {
        console.error("Failed to fetch request details for deactivation notice:", err);
      }
    } catch (err) {
      console.error("Failed to deactivate request:", err);
    } finally {
      setDeactivatingId(null);
      setPendingDeactivateId(null);
    }
  };

  const handleDeactivateCancel = () => {
    setConfirmOpen(false);
    setPendingDeactivateId(null);
  };

  // ── Step 1 ─────────────────────────────────────────────────────────────────
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [variant, setVariant] = useState("");
  const [fromYear, setFromYear] = useState("");
  const [toYear, setToYear] = useState("");
  const [colour, setColour] = useState("");
  const [mileage, setMileage] = useState("");
  // null = the buyer hasn't chosen yet, so the default (Used / Right Hand,
  // when those options exist) applies.
  const [conditionChoice, setCondition] = useState<string | null>(null);
  const [steeringChoice, setSteering] = useState<string | null>(null);

  // ── Step 2 ─────────────────────────────────────────────────────────────────
  const [importerFrom, setImporterFrom] = useState(ALL_IMPORTERS);
  const [sellers, setSellers] = useState<SellerProfile[]>([]);
  const [sellersLoading, setSellersLoading] = useState(false);

  useEffect(() => {
    if (step !== 2 || sellers.length > 0) return;
    setSellersLoading(true);
    getSalesUsers()
      .then(setSellers)
      .catch(() => setSellers([]))
      .finally(() => setSellersLoading(false));
  }, [step, sellers.length]);

  // ── Step 3 ─────────────────────────────────────────────────────────────────
  const [fromBudget, setFromBudget] = useState("");
  const [toBudget, setToBudget] = useState("");
  const [flexibleBudget, setFlexibleBudget] = useState(false);
  const [timeline, setTimeline] = useState("");

  // ── Step 4 ─────────────────────────────────────────────────────────────────
  const [message, setMessage] = useState("");

  // ── Static API data ────────────────────────────────────────────────────────
  const { data: makes, loading: makesLoading } = useApi<Make[]>(getMakes, []);
  const { data: years, loading: yearsLoading } = useApi<Year[]>(getYears, []);
  const { data: colours, loading: coloursLoading } = useApi<Colour[]>(getColours, []);
  const { data: conditions, loading: conditionsLoading } = useApi<Condition[]>(getConditions, []);
  const { data: steerings, loading: steeringsLoading } = useApi<Steering[]>(getSteeringOptions, []);
  const { data: timelines, loading: timelinesLoading } = useApi<ExpectedDeliveryTimeline[]>(getDeliveryTimelines, []);

  const condition = conditionChoice ?? ((conditions ?? []).some((c) => c.name === "Used") ? "Used" : "");
  const steering = steeringChoice ?? ((steerings ?? []).some((c) => c.name === "Right Hand") ? "Right Hand" : "");

  // ── Cascading ──────────────────────────────────────────────────────────────
  const modelsFn = useCallback(() => getModels(make || undefined), [make]);
  const { data: models, loading: modelsLoading } = useApi<Model[]>(make ? modelsFn : null, [make]);
  const variantsFn = useCallback(() => getVariants(model || undefined), [model]);
  const { data: variants, loading: variantsLoading } = useApi<Variant[]>(model ? variantsFn : null, [model]);

  // ── Navigation helpers ─────────────────────────────────────────────────────
  const handleNext = () => {
    if (step === 4) {
      handleSubmit();
    } else {
      setStep((s) => s + 1);
    }
  };

  const handleBack = () => {
    setStep((s) => s - 1);
  };

  // ── Submit ─────────────────────────────────────────────────────────────────
  const handleSubmit = async () => {
    const sendToAll = importerFrom === ALL_IMPORTERS;

    setSubmitting(true);
    setSubmitError(null);

    // "All importers" = an empty importer list; otherwise exactly the one
    // importer the buyer chose.
    const importerRows = sendToAll ? [] : [{ user: importerFrom }];

    const payload = {
      buyer: sessionUser || undefined,
      make: make || undefined,
      model: model || undefined,
      variant: variant || undefined,
      from_year: fromYear || undefined,
      to_year: toYear || undefined,
      colour: colour || undefined,
      mileage: mileage ? Number(mileage) : undefined,
      condition: condition || undefined,
      steering: steering || undefined,
      importer_from: importerRows,
      from_budget: fromBudget ? Number(fromBudget) : undefined,
      to_budget: toBudget ? Number(toBudget) : undefined,
      flexible_budget: flexibleBudget,
      expected_delivery_timeline: timeline || undefined,
      message: message || undefined,
    };

    try {
      const created = await submitRequestCar(payload);
      setRequests((prev) => [created, ...prev]);
      queryClient.invalidateQueries({ queryKey: ["requestedCarsCount"] });
      toast.success("Request Submitted Successfully");

      // Also message the chosen importer directly — creating the chat
      // room first if these two don't already have one — so the request
      // isn't just a record sitting in a list somewhere, it starts an
      // actual conversation. Best-effort: the request itself already
      // succeeded above, so a messaging hiccup here shouldn't look like
      // the whole submission failed.
      if (!sendToAll) {
        try {
          const carSummary = [make, model, variant].filter(Boolean).join(" ") || "a car";
          const yearRange = [fromYear, toYear].filter(Boolean).join("–");
          const budgetRange = fromBudget || toBudget
            ? `PKR ${fromBudget || "0"}${toBudget ? ` - PKR ${toBudget}` : "+"}`
            : null;
          const summary = [
            `New car request: ${carSummary}${yearRange ? ` (${yearRange})` : ""}`,
            budgetRange ? `Budget: ${budgetRange}` : null,
            message ? `Message: ${message}` : null,
          ].filter(Boolean).join("\n");

          const roomId = await getOrCreateChatRoomWithSeller(importerFrom);
          await sendMessage(roomId, summary);

          // Take the buyer straight to that conversation so they can see
          // the message that was just sent, instead of leaving them on
          // this form.
          navigate(`/buyer/messages?room=${roomId}&seller=${encodeURIComponent(importerFrom)}`);
          return;
        } catch (err) {
          console.error("Failed to message importer about the new request:", err);
        }
      }

      // Reset form
      setStep(1);
      setMake(""); setModel(""); setVariant("");
      setFromYear(""); setToYear(""); setColour("");
      setMileage(""); setCondition(null); setSteering(null);
      setImporterFrom(ALL_IMPORTERS);
      setFromBudget(""); setToBudget(""); setFlexibleBudget(false);
      setTimeline(""); setMessage("");
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setSubmitting(false);
    }
  };

  // ── Helpers ────────────────────────────────────────────────────────────────
  const toOpts = (items: { name: string }[] | null): SelectOption[] =>
    (items ?? []).map((i) => ({ value: i.name, label: i.name }));

  // ── Shared "Car Information" fields (used by both Team and Step 1) ─────────
  const carInfoFields = (
    <div className="space-y-3 sm:space-y-4">
      <div className="p-3 sm:p-4 border border-gray-200 rounded-xl">
        <h3 className="text-sm sm:text-md font-semibold text-gray-700 mb-3">Make and model</h3>
        <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-2 gap-3">
          <SelectField
            label="Make"
            value={make}
            onChange={(v) => { setMake(v); setModel(""); setVariant(""); }}
            placeholder="Any"
            options={toOpts(makes)}
            loading={makesLoading}
          />
          <SelectField
            label="Model"
            value={model}
            onChange={(v) => { setModel(v); setVariant(""); }}
            placeholder="Any"
            options={toOpts(models)}
            disabled={!make}
            loading={modelsLoading}
          />
        </div>
      </div>

      <div className="p-3 sm:p-4 border border-gray-200 rounded-xl">
        <h3 className="text-sm sm:text-md font-semibold text-gray-700 mb-3">Year</h3>
        <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-2 gap-3">
          <SelectField label="From" value={fromYear} onChange={setFromYear} placeholder="Any" options={toOpts(years)} loading={yearsLoading} />
          <SelectField label="To" value={toYear} onChange={setToYear} placeholder="Any" options={toOpts(years)} loading={yearsLoading} />
        </div>
      </div>

      <div className="p-3 sm:p-4 border border-gray-200 rounded-xl">
        <h3 className="text-sm sm:text-md font-semibold text-gray-700 mb-3">Variant</h3>
        <SelectField value={variant} onChange={setVariant} placeholder="Any" options={toOpts(variants)} disabled={!model} loading={variantsLoading} />
      </div>

      <div className="p-3 sm:p-4 border border-gray-200 rounded-xl">
        <h3 className="text-sm sm:text-md font-semibold text-gray-700 mb-3">Color Preference</h3>
        <SelectField value={colour} onChange={setColour} placeholder="Any" options={toOpts(colours)} loading={coloursLoading} />
      </div>

      <div className="p-3 sm:p-4 border border-gray-200 rounded-xl">
        <h3 className="text-sm sm:text-md font-semibold text-gray-700 mb-3">Mileage Range</h3>
        <input
          type="number"
          value={mileage}
          onChange={(e) => setMileage(e.target.value)}
          placeholder="Enter mileage (km)"
          className="w-full px-3 py-2.5 text-sm sm:text-md text-gray-900 border border-gray-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FC7844]/30 focus:border-[#FC7844]"
        />
      </div>

      <div className="p-3 sm:p-4 border border-gray-200 rounded-xl">
        <h3 className="text-sm sm:text-md font-semibold text-gray-700 mb-3">Condition</h3>
        <SelectField value={condition} onChange={setCondition} placeholder="Any" options={toOpts(conditions)} loading={conditionsLoading} />
      </div>

      <div className="p-3 sm:p-4 border border-gray-200 rounded-xl">
        <h3 className="text-sm sm:text-md font-semibold text-gray-700 mb-3">Steering</h3>
        <SelectField value={steering} onChange={setSteering} placeholder="Any" options={toOpts(steerings)} loading={steeringsLoading} />
      </div>
    </div>
  );

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-[#F4F4F4]">

      {/* Confirm Dialog */}
      <ConfirmDialog
        open={confirmOpen}
        title="Deactivate Request?"
        description="Are you sure you want to deactivate this request? It will no longer be visible to importers."
        confirmLabel="Yes, Deactivate"
        cancelLabel="Cancel"
        variant="warning"
        onConfirm={handleDeactivateConfirm}
        onCancel={handleDeactivateCancel}
      />

      <div className="max-w-none">
        <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] xl:grid-cols-[400px_1fr] gap-4 sm:gap-6 items-stretch">

          {/* ── Left Panel ──────────────────────────────────────────────── */}
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-visible w-full h-full">

            <div className="rounded-t-2xl px-4 sm:px-5 py-4">
              <h2 className="text-[15px] sm:text-[16px] font-semibold text-[#212123]">Request a Car</h2>
            </div>

            <div className="px-2 sm:px-4 bg-white">
              <StepIndicator current={step} />
            </div>

            <div className="p-3 sm:p-4 overflow-visible">

              {/* SUPPLIER — 4-step wizard */}
              {/* STEP 1 */}
              {step === 1 && carInfoFields}

              {/* STEP 2 */}
              {step === 2 && (
                <div className="space-y-3 sm:space-y-4">
                  <div className="p-3 sm:p-4 border border-gray-200 rounded-xl">
                    <h3 className="text-sm sm:text-md font-semibold text-gray-700 mb-3">Select Importer</h3>
                    <SelectField
                      value={importerFrom}
                      onChange={setImporterFrom}
                      placeholder="All importers"
                      options={[
                        { value: ALL_IMPORTERS, label: "All importers" },
                        ...sellers.map((s) => ({ value: s.user, label: s.full_name || s.user })),
                      ]}
                      loading={sellersLoading}
                    />
                    <p className="text-sm sm:text-md text-gray-500 mt-2">
                      Your request goes to every importer, or pick one to send it to.
                    </p>
                  </div>
                </div>
              )}

              {/* STEP 3 */}
              {step === 3 && (
                <div className="space-y-3 sm:space-y-4">
                  <div className="p-3 sm:p-4 border border-gray-200 rounded-xl">
                    <h3 className="text-sm sm:text-md font-semibold text-gray-700 mb-3">Target Budget</h3>
                    <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-2 gap-3">
                      <div>
                        <p className="mb-1.5 text-sm sm:text-md font-medium text-gray-900">From</p>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-600 text-sm sm:text-md">PKR</span>
                          <input
                            type="number"
                            value={fromBudget}
                            onChange={(e) => setFromBudget(e.target.value)}
                            placeholder="Any"
                            className="w-full pl-12 pr-3 py-2.5 text-sm sm:text-md text-gray-900 border border-gray-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FC7844]/30 focus:border-[#FC7844]"
                          />
                        </div>
                      </div>
                      <div>
                        <p className="mb-1.5 text-sm sm:text-md font-medium text-gray-900">To</p>
                        <div className="relative">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-600 text-sm sm:text-md">PKR</span>
                          <input
                            type="number"
                            value={toBudget}
                            onChange={(e) => setToBudget(e.target.value)}
                            placeholder="Any"
                            className="w-full pl-12 pr-3 py-2.5 text-sm sm:text-md text-gray-900 border border-gray-400 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#FC7844]/30 focus:border-[#FC7844]"
                          />
                        </div>
                      </div>
                    </div>
                    <label className="flex items-center gap-2 mt-3 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={flexibleBudget}
                        onChange={(e) => setFlexibleBudget(e.target.checked)}
                        className="w-4 h-4 rounded border-gray-400 accent-[#FC7844]"
                      />
                      <span className="text-sm sm:text-md text-gray-700">Flexible Budget</span>
                    </label>
                  </div>
                  <div className="p-3 sm:p-4 border border-gray-200 rounded-xl">
                    <h3 className="text-sm sm:text-md font-semibold text-gray-700 mb-3">Expected Delivery Timeline</h3>
                    <SelectField value={timeline} onChange={setTimeline} placeholder="Select Timeline" options={toOpts(timelines)} loading={timelinesLoading} />
                  </div>
                </div>
              )}

              {/* STEP 4 */}
              {step === 4 && (
                <div className="p-3 sm:p-4 border border-gray-200 rounded-xl">
                  <h3 className="text-sm sm:text-md font-semibold text-gray-700 mb-3">Your Message</h3>
                  <textarea
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="Low mileage preferred, no accident history..."
                    rows={8}
                    className="w-full px-3 py-2.5 text-sm sm:text-md text-gray-900 border border-gray-400 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#FC7844]/30 focus:border-[#FC7844] resize-none"
                  />
                  {submitError && <p className="mt-2 text-sm sm:text-md text-red-500">{submitError}</p>}
                </div>
              )}
            </div>

            {(
              <div className="flex justify-end gap-2 rounded-b-2xl bg-[#E8E8E8] px-3 py-3 sm:gap-3 sm:px-4">
                {step > 1 && (
                  <button
                    type="button"
                    onClick={handleBack}
                    className="flex items-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-xl border border-gray-200 text-sm sm:text-md text-gray-600 font-medium hover:bg-gray-50 transition-colors shrink-0"
                  >
                    <ChevronLeft className="w-4 h-4" /> Back
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleNext}
                  disabled={submitting}
                  className={`flex items-center justify-center gap-2 px-6 sm:px-8 py-2.5 rounded-[10px] bg-[#F0652E] hover:bg-[#d9561f] text-white text-sm sm:text-md font-semibold transition-all disabled:opacity-70 ${step === 1 ? "" : "ml-auto"}`}
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  {step === 4 ? "Submit Request" : "Next"}
                </button>
              </div>
            )}
          </div>

          {/* ── Right Panel ─────────────────────────────────────────────── */}
          <div className="w-full min-w-0 rounded-2xl bg-[#EAEAEA] p-3 sm:p-4 lg:min-h-[calc(100vh-120px)]">
            {requestsLoading ? (
              <div className="flex items-center justify-center min-h-[300px] sm:min-h-[400px] gap-2 text-[#9898A2]">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span className="text-sm sm:text-md">Loading requests...</span>
              </div>
            ) : requests.length === 0 ? (
              <div className="flex flex-col items-center justify-center min-h-[300px] sm:min-h-[400px] lg:min-h-[calc(100vh-152px)] text-[#9898A2] gap-2 px-4 text-center">
                <Car className="w-12 h-12" strokeWidth={1.25} />
                <p className="text-[18px] sm:text-[20px] leading-tight">You did not request<br />any car yet</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 dwide:grid-cols-4 gap-3 sm:gap-4">
                {requests.map((r) => (
                  <RequestCard
                    key={r.name}
                    record={r}
                    onDeactivate={() => handleDeactivateClick(r.name)}
                    deactivating={deactivatingId === r.name}
                  />
                ))}
              </div>
            )}
          </div>

        </div>
      </div>
    </div>
  );
}