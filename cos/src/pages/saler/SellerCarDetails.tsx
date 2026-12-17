import React, { useState, useEffect, useRef } from 'react';
import { exteriorFirstUrls } from "@/lib/orderPhotos";
import CarImage from "@/components/ui/CarImage"
import CitySelect from "@/components/ui/CitySelect"
import { getAdDates, getAdLifecycle, manualExpireFrom, expireAd } from "@/api/adLifecycle";
import { RenewDialog } from "./MyCars";
import { createPortal } from "react-dom";
import { useParams, useNavigate } from 'react-router-dom';
import { useOfferMoney } from '@/lib/useMoney';
import { cleanAmount } from '@/lib/cleanAmount';
import { getAdDetail, getChatCountForAd } from '@/api/vehicles';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getStoredSid, getCsrfToken } from '@/api/auth';
import toast from 'react-hot-toast';

import ImageGallery from '../../components/ui/ImageGallery';
import { uploadFile, getFriendlyErrorMessage } from '@/api/ad';
import {
  useMakes, useYears, useBodyTypes, useColours,
  useGearboxes, useFuelTypes, useEnginePower, useAccelerationRanges,
  useDriveTypes, useBootSpaces, useDoorOptions, useSeatOptions, useVehicleStatuses,
} from '../../api/frappe-rest-api';
// Model/Variant/Port option hooks already exist in hooks/useVehicles.ts
// (same module BuyerHome.tsx pulls useAds/useCities/useAllSellers from) —
// useModels and useVariants are the cascading kind (gated on `enabled`),
// so they naturally stay empty until a Make / Model+Year is selected.
import { useModels, useVariants, useAllPorts } from '../../hooks/useVehicles';
import { useOffersForAd, acceptOffer, holdOffer } from '../../api/useoffer';
import type { AdOffer } from '../../api/useoffer';




import {
  Loader2, Eye, ImageIcon, MessageSquare,
  Clock, Save, X, Calendar, ChevronDown,
  Plus, Trash2,User,
} from 'lucide-react';
import Edit from "../../assets/icons/Edit.svg"
import Warranty from "../../assets/Overview/Warranty.svg";
import BodyColor from "../../assets/Overview/BodyColor.svg";
import BodyType from "../../assets/Overview/BodyType.svg";
import Doors from "../../assets/Overview/Doors.svg";
import EmissionClass from "../../assets/Overview/EmissionClass.svg";
import EngineSize from "../../assets/Overview/Engine.svg";
import FuelType from "../../assets/Overview/FuelType.svg";
import GearBox from "../../assets/Overview/GearBox.svg";
import Range from "../../assets/Overview/Range.svg";
import Seats from "../../assets/Overview/Seats.svg";
import Mileage from "../../assets/Overview/mileage.svg";
import Registration from "../../assets/Overview/registration.svg";


const BASE_URL = import.meta.env.VITE_API_BASE_URL as string;

// The Status dropdown and the To City box on the side card are switched off for now.
const SHOW_STATUS_AND_CITY = false;
const DOCTYPE = 'Ad';
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_AUCTION_REPORT_SIZE = 20 * 1024 * 1024;
// Per-type cap (Exterior counted separately from Interior) — previously
// nothing enforced this at all, so selecting e.g. 16 files just uploaded
// and attached all 16 with no limit.
const MAX_IMAGES = 10;

const ACCEPTED_AUCTION_REPORT_EXTENSIONS = /\.(pdf|docx?|doc|jpe?g|png)$/i;
const ACCEPTED_AUCTION_REPORT_MIME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
];

// ─── Field-level limits ─────────────────────────────────────────────────────
// Centralised here so the Overview grid, the Main section, and their
// respective validators all read from the same numbers.
const MAX_REASONABLE_MILEAGE = 2_000_000; // km
const MAX_REASONABLE_PRICE = 1_000_000_000; // in whatever currency the Ad uses
const MAX_MILEAGE_DIGITS = 10;
const MAX_RANGE_LENGTH = 10;
const MAX_WARRANTY_LENGTH = 20;
const MAX_EMISSION_LENGTH = 20;
const MAX_DESCRIPTION_LENGTH = 2000;

// ─── Attachment identity helper ────────────────────────────────────────────
// Every AttachmentRow gets a client-side-only `_key`, generated here,
// completely independent of the image URL. This is what fixes the "delete
// one image, several disappear" bug: the old code matched rows to delete
// by `row.image === url`, so if two uploads ever ended up with the same
// stored URL (very common — phone photos are often named IMG_0001.jpg,
// photo.jpg, etc., and the backend can return the same path for
// same-named files), removing "one" of them actually removed every row
// sharing that URL. `_key` is stripped back out in mapStateToFrappe()
// before the payload is sent to Frappe, so the backend never sees it.
function makeAttachmentKey(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `att-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface AttachmentRow {
  image: string;
  image_type?: 'Interior' | 'Exterior';
  /** 1 = shown on the car card (the seller picks up to 3). */
  show_on_card?: 0 | 1;
  // Client-side only — see makeAttachmentKey() above. Never sent to Frappe.
  _key?: string;
}

const MAX_CARD_PHOTOS = 3;

interface EditState {
  [key: string]: string | number | string[] | AttachmentRow[];
}

interface OverviewField {
  key: string;
  label: string;
  icon: string;          // imported SVG path
  optionsKey?: string;
  highlight?: boolean;   // render the value in orange
  noData?: boolean;      // reserved for a field with no backing doctype
                          // field yet — always shows "—" and stays
                          // read-only even in edit mode. No overview
                          // field currently uses this (Range used to,
                          // until Ad.range was wired up — see git history
                          // if a future field needs the same placeholder
                          // treatment).
  suffix?: string;       // appended only when a value exists
  isNumber?: boolean;    // format with thousands separators
  maxLength?: number;    // caps characters allowed while editing (free-text fields)
  digitsOnly?: boolean;  // strips non-digit characters as the user types
}

interface RawCarData {
  name: string;
  make?: string;
  model?: string;
  variant?: string;
  mileage?: number;
  price?: number;
  year?: string | number;
  description?: string;
  from_port?: string;
  to_port?: string;
  sold?: number;
  auction_report?: string;
  verified_auction_sheet?: number;
  verification_status?: string;
  range?: string;
  attachments?: AttachmentRow[];
  features?: Array<{ feature: string } | string>;
  images?: string[];
  views?: number;
  creation?: string;
  expiry_date?: string;
  status?: string;
  [key: string]: unknown;
}

// ─── Overview fields ──────────────────────────────────────────────────────────
const overviewFields: OverviewField[] = [
  { key: 'mileage',       label: 'Mileage',        icon: Mileage,       suffix: 'miles', isNumber: true, highlight: true, maxLength: MAX_MILEAGE_DIGITS, digitsOnly: true },
  // 'year' now has optionsKey wired up — allOptions.year is already
  // fetched by useAllVehicleOptions() via useYears(), it just wasn't
  // passed through to this field before.
  { key: 'year',          label: 'Registration',   icon: Registration,  optionsKey: 'year' },
  { key: 'fuel_type',     label: 'Fuel type',      icon: FuelType,      optionsKey: 'fuel_type' },
  { key: 'doors',         label: 'Doors',          icon: Doors,         optionsKey: 'doors' },
  // Range comes straight from Ad.range — plain free-text field, same
  // treatment as Warranty/Emission class below, capped at 10 characters.
  { key: 'range',         label: 'Range',          icon: Range,         maxLength: MAX_RANGE_LENGTH },
  { key: 'body_type',     label: 'Body type',      icon: BodyType,      optionsKey: 'body_type' },
  { key: 'gearbox',       label: 'Gearbox',        icon: GearBox,       optionsKey: 'gearbox' },
  { key: 'seats',         label: 'Seats',          icon: Seats,         optionsKey: 'seats' },
  { key: 'colour',        label: 'Body color',     icon: BodyColor,     optionsKey: 'colour' },
  { key: 'warranty',      label: 'Warranty',       icon: Warranty,      maxLength: MAX_WARRANTY_LENGTH },
  { key: 'engine_size',   label: 'Engine',         icon: EngineSize,    optionsKey: 'engine_power' },
  { key: 'co2_emissions', label: 'Emission class', icon: EmissionClass, highlight: true, maxLength: MAX_EMISSION_LENGTH },
];

// ─── Contact information toggles ───────────────────────────────────────────────
// Check fields on the Ad doctype, set from the same section on the Add Car
// form (pages/saler/Addcar.tsx).
const CONTACT_INFO_FIELDS: { key: string; label: string }[] = [
  { key: 'show_contact_number',    label: 'Contact Number' },
  { key: 'enable_system_chat',       label: 'System Chat' },
  { key: 'enable_whatsapp_contact',   label: 'WhatsApp Contact' },
  { key: 'show_other_contact_information', label: 'Other Information' },
];

// ─── Value formatter ──────────────────────────────────────────────────────────
function formatOverviewValue(field: OverviewField, raw: string | number): string {
  if (field.noData) return '—';
  if (raw === '' || raw === null || raw === undefined) return '—';
  const base = field.isNumber && typeof raw === 'number' ? raw.toLocaleString() : String(raw).trim();
  if (base === '') return '—';
  return field.suffix ? `${base} ${field.suffix}` : base;
}

// ─── Client-side validation ────────────────────────────────────────────────────
// Catches obviously-bad values (empty/negative/absurdly large numbers,
// or values that are too long) BEFORE they ever hit the network, so the
// user gets an immediate, specific message instead of waiting on a
// round-trip that comes back as a generic Frappe validation error.

function validateMainDetails(state: EditState): string | null {
  const mileage = state.mileage;
  const price = state.price;

  if (mileage !== undefined && mileage !== '') {
    const n = typeof mileage === 'number' ? mileage : Number(mileage);
    if (!Number.isFinite(n) || n < 0) {
      return 'Please enter a valid mileage — it must be a positive number.';
    }
    if (!Number.isInteger(n)) {
      return 'Mileage must be a whole number (no decimals).';
    }
    if (String(Math.trunc(n)).length > MAX_MILEAGE_DIGITS) {
      return `Mileage can be at most ${MAX_MILEAGE_DIGITS} digits.`;
    }
    if (n > MAX_REASONABLE_MILEAGE) {
      return `That mileage looks too high. Please double-check the value (max ${MAX_REASONABLE_MILEAGE.toLocaleString()} km).`;
    }
  }

  if (price !== undefined && price !== '') {
    const n = typeof price === 'number' ? price : Number(price);
    if (!Number.isFinite(n) || n < 0) {
      return 'Please enter a valid price — it must be a positive number.';
    }
    if (n > MAX_REASONABLE_PRICE) {
      return 'That price looks too high. Please double-check the value.';
    }
  }

  return null;
}

// Overview section has its own free-text/number fields (mileage again,
// range, warranty, emission class) — validated separately since they're
// saved through their own SectionCard/edit flow.
function validateOverviewDetails(state: EditState): string | null {
  const mileage = state.mileage;
  if (mileage !== undefined && mileage !== '') {
    const raw = String(mileage);
    if (!/^\d+$/.test(raw)) {
      return 'Mileage must be a whole number (digits only).';
    }
    if (raw.length > MAX_MILEAGE_DIGITS) {
      return `Mileage can be at most ${MAX_MILEAGE_DIGITS} digits.`;
    }
    if (Number(raw) > MAX_REASONABLE_MILEAGE) {
      return `That mileage looks too high. Please double-check the value (max ${MAX_REASONABLE_MILEAGE.toLocaleString()} km).`;
    }
  }

  const range = state.range;
  if (typeof range === 'string' && range.length > MAX_RANGE_LENGTH) {
    return `Range can be at most ${MAX_RANGE_LENGTH} characters.`;
  }

  const warranty = state.warranty;
  if (typeof warranty === 'string' && warranty.length > MAX_WARRANTY_LENGTH) {
    return `Warranty can be at most ${MAX_WARRANTY_LENGTH} characters.`;
  }

  const emission = state.co2_emissions;
  if (typeof emission === 'string' && emission.length > MAX_EMISSION_LENGTH) {
    return `Emission class can be at most ${MAX_EMISSION_LENGTH} characters.`;
  }

  return null;
}

function validateDescription(state: EditState): string | null {
  const description = state.description;
  if (typeof description === 'string' && description.length > MAX_DESCRIPTION_LENGTH) {
    return `Description can be at most ${MAX_DESCRIPTION_LENGTH} characters.`;
  }
  return null;
}

// ─── Frappe helpers ───────────────────────────────────────────────────────────
async function updateFrappeDoc(docName: string, payload: Record<string, unknown>): Promise<void> {
  const sid = getStoredSid();
  const url = `${BASE_URL}/api/resource/${encodeURIComponent(DOCTYPE)}/${encodeURIComponent(docName)}`;

  let res: Response;
  try {
    res = await fetch(url, {
      method: 'PUT',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-Frappe-CSRF-Token': getCsrfToken(),
        ...(sid ? { 'X-Frappe-Session-Id': sid } : {}),
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error(
      "We couldn't reach the server to save your changes. Please check your internet connection and try again."
    );
  }

  if (!res.ok) {
    // Replaces the old `err.message ?? \`HTTP ${res.status}\`` fallback —
    // that surfaced raw things like "FORBIDDEN" or a bare "417" straight
    // to the user. This translates the status/Frappe payload into a short,
    // actionable sentence instead.
    const message = await getFriendlyErrorMessage(res, 'save your changes');
    throw new Error(message);
  }
}

function mapStateToFrappe(state: EditState): Record<string, unknown> {
  const payload: Record<string, unknown> = { ...state };
  // attachments already in correct AttachmentRow[] format — pass through,
  // but strip the client-only `_key` field first so Frappe never sees it.
  // The Ad's photo table is called `vehicle_images` (its features table is
  // `ad_features`, whose rows use a `features` field) — sending them under the
  // old names was silently ignored, so removed/added photos never saved.
  if (Array.isArray(payload.attachments)) {
    payload.vehicle_images = (payload.attachments as AttachmentRow[]).map(
      ({ _key, ...rest }) => rest
    );
    delete payload.attachments;
  }
  if (Array.isArray(payload.features)) {
    payload.ad_features = (payload.features as string[]).map((feat) => ({ features: feat }));
    delete payload.features;
  }
  // remove flat images key if present
  delete payload.images;
  return payload;
}

function formatViewCount(n?: number): string {
  if (n === undefined || n === null || Number.isNaN(n)) return '0';
  if (n < 1000) return String(n);
  if (n < 1_000_000) {
    const k = n / 1000;
    return `${k.toFixed(k < 10 ? 1 : 0)}k`;
  }
  const m = n / 1_000_000;
  return `${m.toFixed(m < 10 ? 1 : 0)}M`;
}

// ─── useAllVehicleOptions ─────────────────────────────────────────────────────
function useAllVehicleOptions() {
  const makes           = useMakes();
  const years           = useYears();
  const bodyTypes       = useBodyTypes();
  const colours         = useColours();
  const gearboxes       = useGearboxes();
  const fuelTypes       = useFuelTypes();
  const enginePower     = useEnginePower();
  const accelerations   = useAccelerationRanges();
  const driveTypes      = useDriveTypes();
  const bootSpaces      = useBootSpaces();
  const doorOptions     = useDoorOptions();
  const seatOptions     = useSeatOptions();
  const vehicleStatuses = useVehicleStatuses();

  return {
    make:           makes.data           ?? [],
    year:           years.data           ?? [],
    body_type:      bodyTypes.data       ?? [],
    colour:         colours.data         ?? [],
    gearbox:        gearboxes.data       ?? [],
    fuel_type:      fuelTypes.data       ?? [],
    engine_power:   enginePower.data     ?? [],
    acceleration:   accelerations.data   ?? [],
    drive_type:     driveTypes.data      ?? [],
    boot_space:     bootSpaces.data      ?? [],
    doors:          doorOptions.data     ?? [],
    seats:          seatOptions.data     ?? [],
    vehicle_status: vehicleStatuses.data ?? [],
  } as Record<string, { name: string }[]>;
}

// ─── EditFieldGrid ────────────────────────────────────────────────────────────
interface EditFieldGridProps {
  field: OverviewField;
  value: string | number;
  editing: boolean;
  onChange: (v: string | number) => void;
  options: { name: string }[];
}

function EditFieldGrid({ field, value, editing, onChange, options }: EditFieldGridProps) {
  const [showDropdown, setShowDropdown] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const hasOptions = field.optionsKey && options.length > 0;
  const filteredOptions = options.filter((opt) =>
    opt.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const displayText = formatOverviewValue(field, value);

  // ── Read-only (matches the design). Any future noData field stays
  // read-only even in edit mode — Range no longer sets noData, so it's
  // fully editable below like every other free-text overview field. ──
  if (!editing || field.noData) {
    return (
      <div className="flex items-center gap-3">
        <img src={field.icon} alt="" className="w-6 h-6 sm:w-7 sm:h-7 flex-shrink-0 object-contain" />
        <div className="min-w-0">
          <p className="text-[15px] sm:text-[17px] font-semibold text-gray-900 leading-tight">{field.label}</p>
          <p className={`text-[13px] sm:text-[15px] mt-1 leading-tight ${field.highlight ? 'text-[#ff6b4a]' : 'text-gray-400'}`}>
            {displayText}
          </p>
        </div>
      </div>
    );
  }

  // ── Editing: searchable dropdown ──
  if (hasOptions) {
    return (
      <div className="relative" ref={dropdownRef}>
        <div className="p-4 bg-white rounded-lg border border-orange-300">
          <div className="flex items-center gap-2.5 mb-2.5">
            <img src={field.icon} alt="" className="w-4 h-4 object-contain" />
            <span className="text-[12px] text-gray-600 font-medium">{field.label}</span>
          </div>
          <div className="relative">
            <input
              type="text"
              placeholder="Search..."
              value={showDropdown ? searchTerm : (value as string)}
              onChange={(e) => { setSearchTerm(e.target.value); setShowDropdown(true); }}
              onFocus={() => setShowDropdown(true)}
              className="text-[13px] text-gray-800 border border-gray-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-orange-300 focus:border-orange-400 w-full transition pr-7"
            />
            <div className="absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none">
              <ChevronDown className="w-3.5 h-3.5 text-gray-400" />
            </div>
          </div>
          {showDropdown && (
            <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-50 max-h-60 overflow-y-auto">
              {filteredOptions.length > 0 ? (
                filteredOptions.map((option) => (
                  <div
                    key={option.name}
                    onClick={() => { onChange(option.name); setSearchTerm(''); setShowDropdown(false); }}
                    className={`px-3 py-2 text-[13px] cursor-pointer transition-colors ${
                      String(value) === option.name
                        ? 'bg-orange-50 text-orange-700 font-semibold'
                        : 'text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    {option.name}
                  </div>
                ))
              ) : (
                <div className="px-3 py-2 text-[13px] text-gray-500 text-center">No options found</div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── Editing: free text (Mileage, Range, Warranty, Emission class) ──
  return (
    <div className="p-4 bg-white rounded-lg border border-orange-300">
      <div className="flex items-center gap-2.5 mb-2.5">
        <img src={field.icon} alt="" className="w-4 h-4 object-contain" />
        <span className="text-[12px] text-gray-600 font-medium">{field.label}</span>
        {field.maxLength && (
          <span className="ml-auto text-[10px] text-gray-400 shrink-0">
            {String(value ?? '').length}/{field.maxLength}
          </span>
        )}
      </div>
      <input
        type="text"
        inputMode={field.digitsOnly ? 'numeric' : undefined}
        value={value}
        maxLength={field.maxLength}
        onChange={(e) => {
          let next = e.target.value;
          if (field.digitsOnly) next = next.replace(/\D/g, '');
          if (field.maxLength) next = next.slice(0, field.maxLength);
          onChange(next);
        }}
        className="text-[13px] text-gray-800 border border-gray-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-orange-300 focus:border-orange-400 w-full transition"
      />
    </div>
  );
}

// ─── SearchableTextInput ────────────────────────────────────────────────────
// Same searchable-dropdown interaction as EditFieldGrid's options branch,
// extracted so it can also back the "main" section's linked fields
// (Make, Model, Variant, From/To Port), which live outside the Overview
// grid and don't go through EditFieldGrid at all.
function SearchableTextInput({
  value,
  onChange,
  options,
  placeholder,
  disabled,
  emptyMessage,
}: {
  value: string;
  onChange: (v: string) => void;
  options: { name: string }[];
  placeholder?: string;
  disabled?: boolean;
  emptyMessage?: string;
}) {
  const [showDropdown, setShowDropdown] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredOptions = options.filter((opt) =>
    opt.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="relative flex-1" ref={ref}>
      <input
        type="text"
        value={showDropdown ? searchTerm : value}
        disabled={disabled}
        onChange={(e) => { setSearchTerm(e.target.value); setShowDropdown(true); }}
        onFocus={() => { if (!disabled) { setSearchTerm(''); setShowDropdown(true); } }}
        placeholder={placeholder}
        className="w-full text-[13px] text-gray-800 border border-gray-200 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-orange-300 focus:border-orange-400 transition disabled:bg-gray-50 disabled:text-gray-400"
      />
      {showDropdown && !disabled && (
        <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-50 max-h-60 overflow-y-auto">
          {filteredOptions.length > 0 ? (
            filteredOptions.map((option) => (
              <div
                key={option.name}
                onClick={() => { onChange(option.name); setSearchTerm(''); setShowDropdown(false); }}
                className={`px-3 py-2 text-[13px] cursor-pointer transition-colors ${
                  value === option.name
                    ? 'bg-orange-50 text-orange-700 font-semibold'
                    : 'text-gray-700 hover:bg-gray-50'
                }`}
              >
                {option.name}
              </div>
            ))
          ) : (
            <div className="px-3 py-2 text-[13px] text-gray-500 text-center">
              {emptyMessage ?? 'No options found'}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── SectionCard ──────────────────────────────────────────────────────────────
function SectionCard({
  title, editing, saving, onEdit, onSave, onCancel, children,
}: {
  title?: string;
  editing: boolean;
  saving?: boolean;
  onEdit: () => void;
  onSave: () => void;
  onCancel: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="p-4 sm:p-5 bg-white border border-gray-100 shadow-sm rounded-xl">
      <div className={`flex items-center mb-3 ${title ? 'justify-between' : 'justify-end'}`}>
        {title && <h3 className="text-[30px] font-medium text-black">{title}</h3>}
        <div className="flex items-center gap-2">
          {editing ? (
            <>
              <button
                onClick={onCancel}
                disabled={saving}
                className="flex items-center gap-1 text-[12px] font-medium text-gray-400 hover:text-gray-600 transition-colors disabled:opacity-40"
              >
                <X className="w-3.5 h-3.5" /> Cancel
              </button>
              <button
                onClick={onSave}
                disabled={saving}
                className="flex items-center gap-1.5 text-[12px] font-semibold text-white bg-orange-500 hover:bg-orange-600 transition-colors px-3 py-1.5 rounded-lg disabled:opacity-60"
              >
                {saving ? (
                  <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                {saving ? 'Saving…' : 'Save'}
              </button>
            </>
          ) : (
            <button onClick={onEdit} className="text-gray-400 transition-colors hover:text-orange-500">
              <img src={Edit} alt="edit" />
            </button>
          )}
        </div>
      </div>
      {children}
    </div>
  );
}

// ─── ImageUploadSection ───────────────────────────────────────────────────────
function ImageUploadSection({
  label,
  imageType,
  attachments,
  uploading,
  onUpload,
  onRemove,
  onToggleCard,
}: {
  label: string;
  imageType: 'Exterior' | 'Interior';
  attachments: AttachmentRow[];
  uploading: boolean;
  onUpload: (files: FileList, type: 'Exterior' | 'Interior') => void;
  // Now takes the row's stable `_key`, not the image URL — removal by URL
  // was the root cause of "delete one, several disappear" when two rows
  // happened to share the same uploaded URL.
  onRemove: (key: string) => void;
  onToggleCard: (key: string) => void;
}) {
  const inputId = `gallery-upload-${imageType.toLowerCase()}`;
  const filtered = attachments.filter((a) => a.image_type === imageType);
  const atLimit = filtered.length >= MAX_IMAGES;

  return (
    <div>
      <label htmlFor={inputId} className={`relative block ${atLimit ? 'cursor-not-allowed' : 'cursor-pointer'}`}>
        <input
          id={inputId}
          type="file"
          multiple
          accept="image/*"
          className="hidden"
          disabled={uploading || atLimit}
          onChange={(e) => e.target.files && onUpload(e.target.files, imageType)}
        />
        <div className={`w-full px-4 sm:px-6 py-6 text-center border-2 border-dashed rounded-lg transition ${
          atLimit
            ? 'border-gray-200 bg-gray-50'
            : 'border-gray-300 hover:border-orange-400 hover:bg-orange-50'
        }`}>
          {uploading ? (
            <div className="flex items-center justify-center gap-2">
              <Loader2 className="w-5 h-5 animate-spin text-orange-500" />
              <span className="text-sm text-gray-500">Uploading…</span>
            </div>
          ) : atLimit ? (
            <p className="text-sm text-gray-400">
              Maximum {MAX_IMAGES} {label.toLowerCase()} images reached — remove one to add another
            </p>
          ) : (
            <>
              <Plus className="w-6 h-6 mx-auto mb-1 text-gray-400" />
              <span className="inline-block px-4 py-1.5 text-sm font-medium text-white bg-orange-500 rounded hover:bg-orange-600">
                + Add {label} Photos
              </span>
              <p className="mt-1.5 text-xs text-gray-400">
                Max {MAX_IMAGES} images · 5 MB each ({filtered.length}/{MAX_IMAGES} used)
              </p>
            </>
          )}
        </div>
      </label>

      {filtered.length > 0 && (
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
          {filtered.map((row) => {
            const rowKey = row._key ?? row.image;
            return (
              <div key={rowKey} className="relative group rounded-lg overflow-hidden border border-gray-200 aspect-square bg-gray-100">
                <CarImage
                  src={row.image.startsWith('http') ? row.image : `${BASE_URL}${row.image}`}
                  className="w-full h-full object-cover"
                  iconClassName="h-8 w-8"
                />
                <button
                  type="button"
                  onClick={() => onToggleCard(rowKey)}
                  title={row.show_on_card ? 'Shown on the car card' : 'Show this photo on the car card'}
                  className={`absolute bottom-1 left-1 rounded px-1.5 py-0.5 text-[10px] font-medium shadow-sm transition ${
                    row.show_on_card ? 'bg-[#FC7844] text-white' : 'bg-white text-black hover:bg-gray-100'
                  }`}
                >
                  {row.show_on_card ? '★ On card' : '☆ Show on card'}
                </button>
                <button
                  type="button"
                  onClick={() => onRemove(rowKey)}
                  // Was opacity-0 group-hover:opacity-100 — on touch
                  // devices there's no real hover state, so the first tap
                  // just triggered the hover styles instead of the click,
                  // meaning it silently took two taps to actually delete.
                  // Now always visible on touch-sized screens; still
                  // hover-revealed on larger pointer-driven screens to
                  // keep the desktop look clean.
                  className="absolute flex items-center justify-center w-6 h-6 top-1 right-1 text-white leading-none bg-red-500 rounded-full opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity hover:bg-red-600"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {filtered.length === 0 && (
        <p className="mt-3 text-xs text-gray-400 text-center">No {label.toLowerCase()} images yet</p>
      )}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function SellerCarDetails() {
  const offerMoney = useOfferMoney();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: car, isLoading, isError } = useQuery({
    queryKey: ['ad-detail', id],
    queryFn: () => getAdDetail(id!),
    enabled: !!id,
  });

  const allOptions = useAllVehicleOptions();
  const { data: offers = [], isLoading: offersLoading } = useOffersForAd(car?.name);
  const { data: chatCountData } = useQuery({
    queryKey: ['chat-count', car?.name],
    queryFn: () => getChatCountForAd(car!.name),
    enabled: !!car?.name,
    staleTime: 1000 * 60 * 2,
  });

  const [editState, setEditState] = useState<EditState | null>(null);
  const [editingSection, setEditingSection] = useState<string | null>(null);
  const [uploadingType, setUploadingType] = useState<'Exterior' | 'Interior' | null>(null);
  const [uploadingReport, setUploadingReport] = useState(false);

  // ── Cascading Make → Model → Variant + Port options ─────────────────────
  // Reads from editState while the "main" section is being edited, falling
  // back to the currently loaded ad otherwise, so the Model/Variant lists
  // are correct even before the user has touched anything. These hooks are
  // called unconditionally (before the isLoading/isError early returns
  // below) since hook order can't change between renders.
  const rawCarForOptions = car as unknown as RawCarData | undefined;
  const editingMakeValue = editState && 'make' in editState
    ? String(editState.make ?? '')
    : (rawCarForOptions?.make ?? '');
  const editingModelValue = editState && 'model' in editState
    ? String(editState.model ?? '')
    : (rawCarForOptions?.model ?? '');
  const editingYearValue = editState && 'year' in editState
    ? String(editState.year ?? '')
    : String(rawCarForOptions?.year ?? '');

  const { data: modelOptions = [] } = useModels(editingMakeValue || undefined);
  const { data: variantOptions = [] } = useVariants(editingModelValue || undefined, editingYearValue || undefined);
  const { data: allPortsOptions = [] } = useAllPorts();

  // Assigns a stable `_key` to every row coming off the server — the raw
  // Frappe attachments data has no client-friendly unique id of its own,
  // and the URL alone isn't safe to use as one (see makeAttachmentKey's
  // comment above). Called once per `handleSectionEdit('gallery')`, so the
  // keys stay stable for the whole editing session instead of being
  // regenerated on every render.
  const parseAttachments = (rawCar: RawCarData): AttachmentRow[] => {
    if (Array.isArray(rawCar.attachments)) {
      return rawCar.attachments.map((row) => ({
        image: row.image,
        image_type: row.image_type ?? 'Exterior',
        show_on_card: (row as { show_on_card?: 0 | 1 }).show_on_card ? (1 as const) : (0 as const),
        _key: makeAttachmentKey(),
      }));
    }
    if (Array.isArray(rawCar.images)) {
      return rawCar.images.map((url) => ({
        image: url,
        image_type: 'Exterior' as const,
        _key: makeAttachmentKey(),
      }));
    }
    return [];
  };

  const [updatingOfferId, setUpdatingOfferId] = useState<string | null>(null);

const acceptOfferMutation = useMutation({
  mutationFn: (offerId: string) => acceptOffer(offerId),
  onMutate: (offerId) => setUpdatingOfferId(offerId),
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: ['offersForAd', car?.name] });
    toast.success('Offer accepted.');
  },
  onError: (err: Error) => toast.error(err.message),
  onSettled: () => setUpdatingOfferId(null),
});

const holdOfferMutation = useMutation({
  mutationFn: (offerId: string) => holdOffer(offerId),
  onMutate: (offerId) => setUpdatingOfferId(offerId),
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: ['offersForAd', car?.name] });
    toast.success('Offer placed on hold.');
  },
  onError: (err: Error) => toast.error(err.message),
  onSettled: () => setUpdatingOfferId(null),
})

  const handleSectionEdit = (section: string) => {
    if (!car) return;
    const rawCar = car as unknown as RawCarData;
    const state: EditState = {};

    for (const key of Object.keys(rawCar)) {
      const val = rawCar[key];
      if (typeof val === 'string' || typeof val === 'number' || Array.isArray(val)) {
        state[key] = val as string | number | string[];
      }
    }

    state.attachments = parseAttachments(rawCar);

    state.features = Array.isArray(rawCar.features)
      ? rawCar.features.map((row) =>
          typeof row === 'object' && row !== null && 'feature' in row
            ? (row as { feature: string }).feature
            : (row as string)
        )
      : [];

    setEditState(state);
    setEditingSection(section);
  };

  const handleSectionCancel = () => {
    setEditState(null);
    setEditingSection(null);
  };

  // ── Gallery: upload new images ────────────────────────────────────────────
  const handleGalleryUpload = async (files: FileList, imageType: 'Exterior' | 'Interior') => {
    const fileArray = Array.from(files);

    // ── Enforce the per-type cap BEFORE uploading anything ──
    // Previously this function had no limit check at all, so selecting 16
    // files for Exterior just uploaded and attached all 16.
    const currentCountForType = ((editState?.attachments as AttachmentRow[]) ?? [])
      .filter((a) => a.image_type === imageType).length;
    const availableSlots = MAX_IMAGES - currentCountForType;

    if (availableSlots <= 0) {
      toast.error(`You already have ${MAX_IMAGES} ${imageType.toLowerCase()} images — remove one before adding more.`);
      return;
    }

    const overLimitCount = Math.max(0, fileArray.length - availableSlots);
    // Only the files that actually fit get uploaded — no point spending
    // bandwidth (and leaving orphaned files on the server) uploading
    // images we're just going to discard for being over the cap.
    const filesToUpload = fileArray.slice(0, availableSlots);

    const oversized = filesToUpload.filter((f) => f.size > MAX_FILE_SIZE);
    if (oversized.length) {
      toast.error(
        `${oversized.map((f) => f.name).join(', ')} ${oversized.length > 1 ? 'exceed' : 'exceeds'} the 5 MB limit.`
      );
      return;
    }

    // This check was missing entirely — the file input's `accept="image/*"`
    // only hints to the OS file picker, it doesn't actually block a
    // non-image file from being selected. Without this, a wrong-format file
    // went straight to the server and came back as a raw, unhelpful error.
    const wrongType = filesToUpload.filter((f) => !f.type.startsWith('image/'));
    if (wrongType.length) {
      toast.error(
        `${wrongType.map((f) => f.name).join(', ')} ${wrongType.length > 1 ? 'are' : 'is'} not a supported image type. Please upload JPG, PNG, or WEBP files.`
      );
      return;
    }

    setUploadingType(imageType);
    try {
      const urls = await Promise.all(filesToUpload.map((f) => uploadFile(f)));
      const newRows: AttachmentRow[] = urls.map((url) => ({
        image: url,
        image_type: imageType,
        show_on_card: 0 as const,
        _key: makeAttachmentKey(),
      }));

      setEditState((prev) => {
        if (!prev) return prev;
        const existing = (prev.attachments as AttachmentRow[]) ?? [];
        return { ...prev, attachments: [...existing, ...newRows] };
      });

      if (overLimitCount > 0) {
        toast.success(
          `${urls.length} ${imageType.toLowerCase()} image(s) uploaded — ${overLimitCount} skipped (max ${MAX_IMAGES} ${imageType.toLowerCase()} images).`
        );
      } else {
        toast.success(`${urls.length} ${imageType.toLowerCase()} image(s) uploaded`);
      }
    } catch (err: unknown) {
      // uploadFile() (api/ad.ts) already throws a friendly, specific
      // message on failure — this fallback only fires for something
      // genuinely unexpected.
      toast.error((err as Error)?.message || "We couldn't upload these images. Please try again.");
    } finally {
      setUploadingType(null);
    }
  };

  // Removal is now by the row's stable `_key`, never by URL — see
  // makeAttachmentKey()'s comment for why matching on URL was unsafe.
  const handleGalleryRemove = (key: string) => {
    setEditState((prev) => {
      if (!prev) return prev;
      const existing = (prev.attachments as AttachmentRow[]) ?? [];
      return { ...prev, attachments: existing.filter((a) => (a._key ?? a.image) !== key) };
    });
  };

  // "Show on card": the seller picks up to 3 photos for the car card.
  const handleGalleryToggleCard = (key: string) => {
    const rows = (editState?.attachments as AttachmentRow[]) ?? [];
    const target = rows.find((a) => (a._key ?? a.image) === key);
    if (!target) return;
    if (!target.show_on_card && rows.filter((a) => a.show_on_card).length >= MAX_CARD_PHOTOS) {
      toast.error(`You can show up to ${MAX_CARD_PHOTOS} photos on the car card.`);
      return;
    }
    setEditState((prev) => {
      if (!prev) return prev;
      const existing = (prev.attachments as AttachmentRow[]) ?? [];
      return {
        ...prev,
        attachments: existing.map((a) =>
          (a._key ?? a.image) === key ? { ...a, show_on_card: a.show_on_card ? (0 as const) : (1 as const) } : a
        ),
      };
    });
  };

  // ── Save mutation ─────────────────────────────────────────────────────────
  const updateMutation = useMutation({
    mutationFn: (fields: EditState) => updateFrappeDoc(car!.name, mapStateToFrappe(fields)),
    onSuccess: () => {
      setEditState(null);
      setEditingSection(null);
      queryClient.invalidateQueries({ queryKey: ['ad-detail', id] });
      toast.success('Ad updated successfully.');
    },
    onError: (err: Error) => {
      // updateFrappeDoc now throws an already-friendly, complete sentence —
      // showing it directly (no "Failed to update:" prefix) avoids
      // redundant/awkward-sounding double phrasing.
      toast.error(err.message);
    },
  });

  // Renew / relist dialog and the manual "Expire this car" switch (allowed 6 months after posting).
  const [renewOpen, setRenewOpen] = useState(false);
  const [expireConfirmOpen, setExpireConfirmOpen] = useState(false);
  const expireMutation = useMutation({
    mutationFn: () => expireAd(car!.name),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ad-detail', id] });
      queryClient.invalidateQueries({ queryKey: ['userwise-ads'] });
      setExpireConfirmOpen(false);
      toast.success('Ad expired. You can relist it any time.', { duration: 2500 });
    },
    onError: (err: Error) => {
      toast.error(err.message, { duration: 2500 });
    },
  });

  const soldMutation = useMutation({
    mutationFn: (sold: number) => updateFrappeDoc(car!.name, { sold }),
    onSuccess: (_, sold) => {
      queryClient.invalidateQueries({ queryKey: ['ad-detail', id] });
      toast.success(sold === 1 ? 'Ad marked as sold.' : 'Ad marked as available.');
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  const statusMutation = useMutation({
    // a car that is no longer "landed" has no destination city
    mutationFn: (vehicle_status: string) =>
      updateFrappeDoc(car!.name, /landed/i.test(vehicle_status) ? { vehicle_status } : { vehicle_status, to_city: '' }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ad-detail', id] });
      toast.success('Vehicle status updated.');
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  const cityMutation = useMutation({
    mutationFn: (to_city: string) => updateFrappeDoc(car!.name, { to_city }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ad-detail', id] });
      toast.success('To City updated.');
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  // ── Auction Report ─────────────────────────────────────────────────────────
  const auctionReportMutation = useMutation({
    mutationFn: (auction_report: string) => updateFrappeDoc(car!.name, { auction_report }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ad-detail', id] });
      toast.success('Auction report updated.');
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  const handleAuctionReportUpload = async (file: File) => {
    if (file.size > MAX_AUCTION_REPORT_SIZE) {
      toast.error(
        `"${file.name}" is too large. The auction report must be under ${MAX_AUCTION_REPORT_SIZE / (1024 * 1024)}MB.`
      );
      return;
    }

    // This type check was missing entirely — only size was validated
    // before. A wrong-format file (e.g. a .zip or .jpg renamed to .pdf)
    // went straight to the server and came back as a raw error.
    const isAcceptedType =
      ACCEPTED_AUCTION_REPORT_MIME_TYPES.includes(file.type) ||
      ACCEPTED_AUCTION_REPORT_EXTENSIONS.test(file.name);
    if (!isAcceptedType) {
      toast.error(`"${file.name}" isn't a supported file type. Please upload a PDF, Word document, JPG or PNG.`);
      return;
    }

    setUploadingReport(true);
    try {
      const url = await uploadFile(file);
      auctionReportMutation.mutate(url);
    } catch (err: unknown) {
      toast.error((err as Error)?.message || "We couldn't upload the auction report. Please try again.");
    } finally {
      setUploadingReport(false);
    }
  };

  const handleAuctionReportRemove = () => {
    auctionReportMutation.mutate('');
  };

  const handleSave = () => {
    if (!editState) return;

    // Catch obviously-invalid values before ever hitting the network.
    // Each section validates only the fields it actually owns.
    if (editingSection === 'main') {
      const validationError = validateMainDetails(editState);
      if (validationError) {
        toast.error(validationError);
        return;
      }
    }

    if (editingSection === 'overview') {
      const validationError = validateOverviewDetails(editState);
      if (validationError) {
        toast.error(validationError);
        return;
      }
    }

    if (editingSection === 'description') {
      const validationError = validateDescription(editState);
      if (validationError) {
        toast.error(validationError);
        return;
      }
    }

    updateMutation.mutate(editState);
  };

  const updateField = (key: string, value: string | number | string[]) => {
    setEditState((prev) => (prev ? { ...prev, [key]: value } : null));
  };

  const displayValue = (key: string): string | number => {
    if (!car) return '';
    const rawCar = car as unknown as RawCarData;
    if (editingSection && editState && key in editState) {
      const v = editState[key];
      if (typeof v === 'string' || typeof v === 'number') return v;
    }
    const val = rawCar?.[key];
    return typeof val === 'string' || typeof val === 'number' ? val : '';
  };

  const currentAttachments = (): AttachmentRow[] => {
    if (editingSection === 'gallery' && editState && 'attachments' in editState) {
      return editState.attachments as AttachmentRow[];
    }
    if (!car) return [];
    const rawCar = car as unknown as RawCarData;
    return parseAttachments(rawCar);
  };

  const allImageUrls = car ? exteriorFirstUrls(currentAttachments()) : [];

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="flex flex-col items-center gap-2">
          <Loader2 className="w-6 h-6 text-blue-600 animate-spin" />
          <p className="text-xs text-gray-500">Loading car details...</p>
        </div>
      </div>
    );
  }

  if (isError || !car) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="text-center">
          <p className="mb-3 text-sm font-medium text-red-600">Failed to load ad</p>
          <button
            onClick={() => navigate('/seller')}
            className="px-3 py-1.5 text-xs text-white bg-blue-600 rounded-md hover:bg-blue-700"
          >
            Go Back
          </button>
        </div>
      </div>
    );
  }

  const rawCar = car as unknown as RawCarData;
  const isSold = rawCar?.sold === 1;

  return (
    <div className="min-h-screen bg-[#F4F4F4] pb-10">
      <div className="flex flex-col xl:flex-row gap-4 xl:gap-2 max-w-none mx-auto">

        <div className="flex-1 min-w-0 space-y-6">
          <ImageGallery
            images={allImageUrls}
            onBack={() => navigate('/seller')}
            showAuctionReport={false}
            containerHeight={380}
            adName={car.name}
            shareText={`${displayValue('make')} ${displayValue('model')}`.trim()}
            galleryBasePath="/seller/car"
            adOwner={car.user}
            viewCount={car.views ?? 0}
            favouriteCount={car.favourite_count ?? 0}
            onEdit={() => navigate(`/seller/addcar?edit=${encodeURIComponent(car.name)}`)}
          />

          <SectionCard
            editing={editingSection === 'main'}
            saving={updateMutation.isPending}
            onEdit={() => handleSectionEdit('main')}
            onSave={handleSave}
            onCancel={handleSectionCancel}
          >
            {editingSection === 'main' ? (
              <div className="space-y-4">
                <div>
                  <label className="text-[12px] font-semibold text-gray-700 block mb-1.5">Make & Model</label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <SearchableTextInput
                      value={displayValue('make') as string}
                      onChange={(v) => {
                        updateField('make', v);
                        // Model/Variant lists depend on Make — clear both
                        // rather than keep a pairing that no longer applies.
                        updateField('model', '');
                        updateField('variant', '');
                      }}
                      options={allOptions.make}
                      placeholder="Make"
                    />
                    <SearchableTextInput
                      value={displayValue('model') as string}
                      onChange={(v) => {
                        updateField('model', v);
                        updateField('variant', '');
                      }}
                      options={modelOptions}
                      placeholder="Model"
                      disabled={!editingMakeValue}
                      emptyMessage={editingMakeValue ? 'No models found' : 'Select a make first'}
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[12px] font-semibold text-gray-700 block mb-1.5">Variant</label>
                  {/* Variant is a Doctype (like Make/Model) — Ad.variant links
                      to it the same way Ad.make/Ad.model do, so the stored
                      value is Variant.name (its primary key), exactly like
                      every other linked field on this page. */}
                  <SearchableTextInput
                    value={displayValue('variant') as string}
                    onChange={(v) => updateField('variant', v)}
                    options={variantOptions.map((v) => ({ name: v.name }))}
                    placeholder="Variant"
                    disabled={!editingModelValue}
                    emptyMessage={editingModelValue ? 'No variants found' : 'Select a model first'}
                  />
                </div>
                <div>
                  <label className="text-[12px] font-semibold text-gray-700 block mb-1.5">Mileage (km)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={MAX_MILEAGE_DIGITS}
                    value={displayValue('mileage') as number}
                    onChange={(e) => {
                      const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, MAX_MILEAGE_DIGITS);
                      updateField('mileage', digitsOnly === '' ? '' : Number(digitsOnly));
                    }}
                    className="w-full text-[13px] text-gray-800 border border-gray-200 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-orange-300 focus:border-orange-400 transition"
                  />
                </div>
                <div>
                  <label className="text-[12px] font-semibold text-gray-700 block mb-1.5">Price ({car?.currency || 'PKR'})</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={displayValue('price') as number}
                    onChange={(e) => updateField('price', Number(cleanAmount(e.target.value)) || 0)}
                    className="w-full text-[13px] text-gray-800 border border-gray-200 rounded-lg px-2.5 py-2 focus:outline-none focus:ring-2 focus:ring-orange-300 focus:border-orange-400 transition"
                  />
                </div>
                <div>
                  <label className="text-[12px] font-semibold text-gray-700 block mb-1.5">Ports</label>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <SearchableTextInput
                      value={displayValue('from_port') as string}
                      onChange={(v) => updateField('from_port', v)}
                      options={allPortsOptions}
                      placeholder="From Port"
                    />
                    <SearchableTextInput
                      value={displayValue('to_port') as string}
                      onChange={(v) => updateField('to_port', v)}
                      options={allPortsOptions}
                      placeholder="To Port"
                    />
                  </div>
                </div>
                {/landed/i.test(String(rawCar.vehicle_status ?? '')) && (
                  <div>
                    <label className="text-[12px] font-semibold text-gray-700 block mb-1.5">To City</label>
                    <CitySelect
                      value={displayValue('to_city') as string}
                      onChange={(v) => updateField('to_city', v)}
                      inputClassName="w-full text-[13px] text-gray-800 border border-gray-200 rounded-lg px-2.5 py-2 pr-8 focus:outline-none focus:ring-2 focus:ring-orange-300 focus:border-orange-400 transition"
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="relative">
                <h2 className="text-[30px] sm:text-[24px] font-medium text-gray-900">
                  {displayValue('make')} {displayValue('model')}
                </h2>
                <p className="w-full sm:w-3/4 mt-1 text-sm text-black">
                  {displayValue('mileage')} km • {displayValue('year')}<br />{displayValue('variant')}
                </p>
                <p className="mt-4 text-[36px] sm:text-[30px] font-medium text-[#FC7844]">{car?.currency || 'PKR'} {displayValue('price')}</p>
                <div className="inline-block mt-4 px-3 py-1.5 text-xs font-medium textblack bg-gray-100 rounded-lg">
                  {displayValue('from_port')} {displayValue('to_port') ? `→ ${displayValue('to_port')}` : ''}
                </div>
              </div>
            )}
          </SectionCard>

          <SectionCard
            title="Overview"
            editing={editingSection === 'overview'}
            saving={updateMutation.isPending}
            onEdit={() => handleSectionEdit('overview')}
            onSave={handleSave}
            onCancel={handleSectionCancel}
          >
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 sm:gap-x-6 gap-y-6 sm:gap-y-10">
              {overviewFields.map((field) => (
                <EditFieldGrid
                  key={field.key}
                  field={field}
                  value={displayValue(field.key) as string | number}
                  editing={editingSection === 'overview'}
                  onChange={(v) => updateField(field.key, v)}
                  options={field.optionsKey ? (allOptions[field.optionsKey] ?? []) : []}
                />
              ))}
            </div>
          </SectionCard>

          <SectionCard
            title="Gallery"
            editing={editingSection === 'gallery'}
            saving={updateMutation.isPending}
            onEdit={() => handleSectionEdit('gallery')}
            onSave={handleSave}
            onCancel={handleSectionCancel}
          >
            {editingSection === 'gallery' ? (
              <div className="space-y-8">
                <div>
                  <h4 className="text-sm font-semibold text-gray-800 mb-3 flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-orange-500 inline-block" />
                    Exterior Images
                    <span className="text-xs font-normal text-gray-400">
                      ({(editState?.attachments as AttachmentRow[] ?? []).filter(a => a.image_type === 'Exterior').length}/{MAX_IMAGES})
                    </span>
                  </h4>
                  <ImageUploadSection
                    label="Exterior"
                    imageType="Exterior"
                    attachments={(editState?.attachments as AttachmentRow[]) ?? []}
                    uploading={uploadingType === 'Exterior'}
                    onUpload={handleGalleryUpload}
                    onRemove={handleGalleryRemove}
                    onToggleCard={handleGalleryToggleCard}
                  />
                </div>

                <div className="border-t border-gray-100" />

                <div>
                  <h4 className="text-sm font-semibold text-gray-800 mb-3 flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-blue-500 inline-block" />
                    Interior Images
                    <span className="text-xs font-normal text-gray-400">
                      ({(editState?.attachments as AttachmentRow[] ?? []).filter(a => a.image_type === 'Interior').length}/{MAX_IMAGES})
                    </span>
                  </h4>
                  <ImageUploadSection
                    label="Interior"
                    imageType="Interior"
                    attachments={(editState?.attachments as AttachmentRow[]) ?? []}
                    uploading={uploadingType === 'Interior'}
                    onUpload={handleGalleryUpload}
                    onRemove={handleGalleryRemove}
                    onToggleCard={handleGalleryToggleCard}
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {(['Exterior', 'Interior'] as const).map((type) => {
                  const imgs = currentAttachments().filter((a) => a.image_type === type);
                  return (
                    <div key={type}>
                      <p className="text-xs font-semibold text-gray-500 mb-2 flex items-center gap-1.5">
                        <span className={`w-1.5 h-1.5 rounded-full inline-block ${type === 'Exterior' ? 'bg-orange-500' : 'bg-blue-500'}`} />
                        {type} ({imgs.length})
                      </p>
                      {imgs.length > 0 ? (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          {imgs.map((row) => (
                            <div key={row._key ?? row.image} className="relative aspect-square rounded-lg overflow-hidden border border-gray-100 bg-gray-100">
                              <CarImage
                                src={row.image.startsWith('http') ? row.image : `${BASE_URL}${row.image}`}
                                className="w-full h-full object-cover"
                                iconClassName="h-8 w-8"
                              />
                              {row.show_on_card ? (
                                <span className="absolute bottom-1 left-1 rounded bg-[#FC7844] px-1.5 py-0.5 text-[10px] font-medium text-white shadow-sm">★ On card</span>
                              ) : null}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-gray-400">No {type.toLowerCase()} images</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>

          <SectionCard
            title="Description"
            editing={editingSection === 'description'}
            saving={updateMutation.isPending}
            onEdit={() => handleSectionEdit('description')}
            onSave={handleSave}
            onCancel={handleSectionCancel}
          >
            {editingSection === 'description' ? (
              <div>
                <textarea
                  value={displayValue('description') as string}
                  onChange={(e) => updateField('description', e.target.value.slice(0, MAX_DESCRIPTION_LENGTH))}
                  maxLength={MAX_DESCRIPTION_LENGTH}
                  className="w-full text-[13px] text-gray-800 border border-gray-200 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-orange-300 focus:border-orange-400 transition"
                  rows={4}
                />
                <p className="mt-1 text-right text-[11px] text-gray-400">
                  {String(displayValue('description') ?? '').length}/{MAX_DESCRIPTION_LENGTH}
                </p>
              </div>
            ) : (
              <p className="text-sm leading-relaxed text-gray-600 break-words whitespace-pre-wrap">{displayValue('description') || '—'}</p>
            )}
          </SectionCard>

          <SectionCard
            title="Contact Information"
            editing={editingSection === 'contactInfo'}
            saving={updateMutation.isPending}
            onEdit={() => handleSectionEdit('contactInfo')}
            onSave={handleSave}
            onCancel={handleSectionCancel}
          >
            <div className="divide-y divide-gray-100">
              {CONTACT_INFO_FIELDS.map(({ key, label }) => {
                const isOn = Number(displayValue(key)) === 1
                return (
                  <div key={key} className="flex items-center justify-between py-3">
                    <span className="text-sm font-medium text-gray-800">{label}</span>
                    {editingSection === 'contactInfo' ? (
                      <button
                        type="button"
                        onClick={() => updateField(key, isOn ? 0 : 1)}
                        className={`relative inline-flex items-center h-7 transition-colors rounded-full w-14 ${
                          isOn ? 'bg-[#5BAE5B]' : 'bg-gray-300'
                        }`}
                      >
                        <span className={`absolute text-[10px] font-bold text-white ${isOn ? 'left-2' : 'right-2'}`}>
                          {isOn ? 'YES' : 'NO'}
                        </span>
                        <span
                          className={`inline-block w-5 h-5 transform bg-white rounded-full shadow transition-transform ${
                            isOn ? 'translate-x-[1.85rem]' : 'translate-x-1'
                          }`}
                        />
                      </button>
                    ) : (
                      <span
                        className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                          isOn ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'
                        }`}
                      >
                        {isOn ? 'Yes' : 'No'}
                      </span>
                    )}
                  </div>
                )
              })}
            </div>
          </SectionCard>

          <div className="p-4 sm:p-5 bg-white border border-gray-100 shadow-sm rounded-xl">
            <h3 className="mb-3 text-[30px] font-medium text-gray-800">Auction Report</h3>

            {Number(rawCar.verified_auction_sheet) === 1 ? (
              <p className="mb-3 inline-block rounded-md bg-[#E6F4EA] px-3 py-1 text-sm font-medium text-[#1E7B34]">✓ Auction sheet verified</p>
            ) : rawCar.verification_status === 'Pending' ? (
              <p className="mb-3 inline-block rounded-md bg-[#FFF4E5] px-3 py-1 text-sm font-medium text-[#B26A00]">Verification pending: our team is checking your auction report</p>
            ) : rawCar.verification_status === 'Rejected' ? (
              <p className="mb-3 inline-block rounded-md bg-[#FDECEC] px-3 py-1 text-sm font-medium text-[#B3261E]">Verification rejected: the fee was released to your wallet</p>
            ) : null}

            <label className="relative block cursor-pointer">
              <input
                type="file"
                accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                className="hidden"
                disabled={uploadingReport || auctionReportMutation.isPending}
                onChange={(e) => e.target.files?.[0] && handleAuctionReportUpload(e.target.files[0])}
              />
              <div className="flex items-center justify-between w-full px-4 py-2.5 border border-gray-300 rounded-lg hover:border-orange-400 transition">
                <span className="text-sm text-gray-700 truncate">
                  {uploadingReport
                    ? 'Uploading…'
                    : rawCar.auction_report
                      ? rawCar.auction_report.split('/').pop()
                      : 'Upload auction report (PDF, Word, JPG or PNG)'}
                </span>
                {uploadingReport ? (
                  <Loader2 className="w-4 h-4 text-orange-500 animate-spin shrink-0" />
                ) : (
                  <Plus className="w-4 h-4 text-gray-400 shrink-0" />
                )}
              </div>
            </label>

            {rawCar.auction_report && (
              <div className="flex items-center justify-between gap-2 px-3 py-2 mt-3 rounded-lg bg-gray-50">
                <a
                  href={rawCar.auction_report.startsWith('http') ? rawCar.auction_report : `${BASE_URL}${rawCar.auction_report}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-blue-600 truncate hover:underline"
                >
                  View current report
                </a>
                <button
                  type="button"
                  onClick={handleAuctionReportRemove}
                  disabled={auctionReportMutation.isPending}
                  title="Remove auction report"
                  className="text-red-500 transition-colors shrink-0 hover:text-red-600 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {auctionReportMutation.isPending ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Trash2 className="w-4 h-4" />
                  )}
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="w-full xl:w-[400px] xl:flex-shrink-0 space-y-4 pt-0 xl:pt-[60px]">

          <div className="flex flex-col gap-2 p-[20px] bg-white rounded-xl">
            <div className="flex items-center justify-between px-4 py-3 bg-gray-200/60 rounded-xl h-[35px]">
              <div className="flex items-center gap-2 text-gray-700">
                <Eye className="w-4 h-4" />
                <span className="text-[16px] font-medium">View</span>
              </div>
              <span className="text-sm font-semibold text-gray-900">
                {formatViewCount(rawCar.views)}
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-3 bg-gray-200/60 rounded-xl h-[35px]">
              <div className="flex items-center gap-2 text-gray-700">
                <ImageIcon className="w-4 h-4" />
                <span className="text-[16px] font-medium">Photos</span>
              </div>
              <span className="text-[16px] font-semibold text-gray-900">
                {currentAttachments().length}
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-3 bg-gray-200/60 rounded-xl h-[35px]">
              <div className="flex items-center gap-2 text-gray-700">
                <MessageSquare className="w-4 h-4" />
                <span className="text-[16px] font-medium">Chat</span>
              </div>
              <span className="text-[16px] font-semibold text-gray-900">
                {chatCountData?.count ?? 0}
              </span>
            </div>

            {/* Status + To City: hidden for now (not needed yet). Set SHOW_STATUS_AND_CITY to true to bring them back. */}
            {SHOW_STATUS_AND_CITY && (
              <>
                <div className="flex items-center justify-between gap-2 px-4 py-3 bg-gray-200/60 rounded-xl h-[35px]">
                  <span className="text-[16px] font-medium text-gray-700">Status</span>
                  <div className="flex min-w-0 items-center gap-1.5">
                    {statusMutation.isPending && <Loader2 className="w-3.5 h-3.5 text-gray-500 animate-spin shrink-0" />}
                    <select
                      value={String(rawCar.vehicle_status ?? '')}
                      disabled={statusMutation.isPending}
                      onChange={(e) => statusMutation.mutate(e.target.value)}
                      className="min-w-0 max-w-[150px] cursor-pointer truncate bg-transparent text-right text-[16px] font-semibold text-gray-900 focus:outline-none disabled:opacity-50"
                    >
                      {!rawCar.vehicle_status && <option value="" disabled>Not set</option>}
                      {allOptions.vehicle_status.map((s) => (
                        <option key={s.name} value={s.name}>{s.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/landed/i.test(String(rawCar.vehicle_status ?? '')) && (
                  <div className="px-4 py-3 bg-gray-200/60 rounded-xl">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-[16px] font-medium text-gray-700">To City</span>
                      {cityMutation.isPending && <Loader2 className="w-3.5 h-3.5 text-gray-500 animate-spin shrink-0" />}
                    </div>
                    <CitySelect
                      value={String(rawCar.to_city ?? '')}
                      onChange={(city) => cityMutation.mutate(city)}
                      inputClassName="w-full text-[14px] text-gray-800 bg-white border border-gray-200 rounded-lg px-2.5 py-2 pr-8 focus:outline-none focus:ring-2 focus:ring-orange-300 focus:border-orange-400 transition"
                    />
                  </div>
                )}
              </>
            )}

            <div className="flex items-center justify-between px-4 py-3 bg-gray-200/60 rounded-xl h-[35px]">
              <div className="flex items-center gap-2 text-gray-700">
                <span className="text-[16px] font-medium">Mark as Sold</span>
                {isSold && (
                  <span className="text-[10px] font-semibold text-white bg-[#ff6b4a] px-2 py-0.5 rounded-full">
                    Sold
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={soldMutation.isPending}
                onClick={() => soldMutation.mutate(isSold ? 0 : 1)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors disabled:opacity-50 ${
                  isSold ? 'bg-[#ff6b4a]' : 'bg-gray-300'
                }`}
              >
                {soldMutation.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 text-white animate-spin mx-auto" />
                ) : (
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      isSold ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                )}
              </button>
            </div>

            {(() => {
              const life = getAdLifecycle(rawCar)
              const isExpired = life?.kind === 'expired'
              const { allowed, from } = manualExpireFrom(rawCar)
              // Turning it on needs a 6-month-old ad; turning it off on an expired ad relists it.
              const canToggle = isExpired || allowed
              return (
                <div className="px-4 py-3 bg-gray-200/60 rounded-xl">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[16px] font-medium text-gray-700">Expire this car</span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isExpired}
                      disabled={!canToggle || expireMutation.isPending}
                      onClick={() => (isExpired ? setRenewOpen(true) : setExpireConfirmOpen(true))}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                        isExpired ? 'bg-[#7CB669]' : 'bg-gray-300'
                      }`}
                    >
                      {expireMutation.isPending ? (
                        <Loader2 className="w-3.5 h-3.5 text-white animate-spin mx-auto" />
                      ) : (
                        <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${isExpired ? 'translate-x-6' : 'translate-x-1'}`} />
                      )}
                    </button>
                  </div>
                  <p className="mt-1 text-[13px] leading-snug text-gray-500">
                    Your car will no longer be visible to the public. You can make it public again whenever you like.
                  </p>
                  {!canToggle && from && (
                    <p className="mt-1 text-[12px] font-medium text-[#B3261E]">Available 6 months after posting, from {from}.</p>
                  )}
                </div>
              )
            })()}

            {(() => {
              const life = getAdLifecycle(rawCar)
              const { listedOn, expiresOn } = getAdDates(rawCar)
              if (!listedOn && !expiresOn) return null
              const isExpired = life?.kind === 'expired'
              const isExpiring = life?.kind === 'expiring'
              return (
                <div className="mt-3 rounded-xl border border-gray-200 bg-white px-[34px] py-[22px] text-[18px] leading-snug text-[#212123]">
                  {listedOn && <p>Listed on {listedOn}</p>}
                  {expiresOn && isExpired ? (
                    <div className="mt-2 flex items-center justify-between gap-3">
                      <p className="text-[#FF0A3C]">Expired on {expiresOn}</p>
                      <span className="shrink-0 rounded-[6px] bg-[#FF0A3C] px-3 py-0.5 text-[15px] font-semibold text-white">Expired</span>
                    </div>
                  ) : (
                    expiresOn && <p className="mt-2">Expires on {expiresOn}</p>
                  )}
                  {isExpiring && (
                    <span className="mt-2 inline-block rounded-[6px] border border-[#FF0A3C] px-3 py-0.5 text-[15px] text-[#FF0A3C]">
                      Your ad will expire soon
                    </span>
                  )}
                  {(isExpired || isExpiring) && (
                    <button
                      type="button"
                      onClick={() => setRenewOpen(true)}
                      className={`mt-4 h-[48px] w-full rounded-[10px] text-[18px] text-white transition-opacity hover:opacity-90 ${isExpired ? 'bg-[#212123]' : 'bg-[#3D53A0]'}`}
                    >
                      {isExpired ? 'Relist' : 'Renew'}
                    </button>
                  )}
                </div>
              )
            })()}

            {renewOpen && (() => {
              const life = getAdLifecycle(rawCar)
              return life ? (
                <RenewDialog
                  car={car as never}
                  info={life}
                  onClose={() => setRenewOpen(false)}
                  onDone={() => {
                    queryClient.invalidateQueries({ queryKey: ['ad-detail', id] })
                  }}
                />
              ) : null
            })()}

            {expireConfirmOpen && createPortal(
              <div
                className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm"
                onClick={expireMutation.isPending ? undefined : () => setExpireConfirmOpen(false)}
              >
                <div role="dialog" aria-modal="true" className="w-full max-w-[400px] rounded-[20px] bg-white p-7 text-center shadow-2xl" onClick={(e) => e.stopPropagation()}>
                  <h3 className="text-[22px] font-semibold text-[#212123]">Expire this car?</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-[#656565]">
                    It will no longer be visible to the public. You can relist it whenever you like.
                  </p>
                  <div className="mt-6 grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setExpireConfirmOpen(false)}
                      disabled={expireMutation.isPending}
                      className="h-[48px] rounded-[10px] border border-[#D8D8D8] text-[16px] font-medium text-[#212123] hover:bg-gray-50 disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => expireMutation.mutate()}
                      disabled={expireMutation.isPending}
                      className="flex h-[48px] items-center justify-center gap-2 rounded-[10px] bg-[#212123] text-[16px] font-medium text-white hover:opacity-90 disabled:opacity-70"
                    >
                      {expireMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                      Yes, expire
                    </button>
                  </div>
                </div>
              </div>,
              document.body
            )}
          </div>

          <div className="bg-[#181818] rounded-2xl p-4 overflow-hidden shadow-lg">
            <h3 className="mb-4 text-base font-semibold text-white">Received Offers</h3>
            <div className="space-y-3 max-h-[700px] overflow-y-auto pr-1 custom-scrollbar">
              {offersLoading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="w-5 h-5 text-white animate-spin" />
                </div>
              ) : offers.length === 0 ? (
                <div className="py-8 text-center">
                  <p className="text-sm text-gray-400">No offers received yet</p>
                </div>
              ) : (
                offers.map((offer: AdOffer, i: number) => (
                  <div
                    key={offer.name}
                    onClick={() => navigate(`/seller/offers?ad=${encodeURIComponent(car.name)}`)}
                    className="relative p-3 bg-white shadow-sm rounded-xl cursor-pointer"
                  >
                    <div className="absolute top-0 left-0 px-1.5 py-0.5 text-[10px] font-bold text-[#ff6b4a] bg-[#ffe4dc] rounded-br-lg rounded-tl-xl">
                      {String(i + 1).padStart(2, '0')}
                    </div>
                    <div className="flex flex-wrap sm:flex-nowrap gap-3 mt-3">
                      <div className="flex-shrink-0 w-10 h-10 overflow-hidden bg-gray-200 rounded-full">
                        {offer.buyerAvatar ? (
                          <img src={offer.buyerAvatar} alt={offer.buyerName} className="w-full h-full object-cover" />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center bg-gray-100">
                            <User className="h-5 w-5 text-gray-400" strokeWidth={1.5} />
                          </div>
                        )}
                                              </div>
                      <div className="flex-1 min-w-[140px]">
                        <h4 className="text-sm font-semibold text-gray-900 truncate">{offer.buyerName}</h4>
                        <p className="text-[11px] text-gray-500 mt-0.5">Offer Price</p>
                        <p className="text-lg font-bold text-[#ff6b4a] leading-tight">
                          {offerMoney(offer)}
                        </p>
                        <div className="flex items-center gap-3 mt-2 text-[10px] text-gray-500">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3" />
                            {new Date(offer.creation).toLocaleDateString()}
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {new Date(offer.creation).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-row sm:flex-col gap-2 w-full sm:w-[85px] mt-2 sm:mt-0" onClick={(e) => e.stopPropagation()}>
  <button
    onClick={() => holdOfferMutation.mutate(offer.name)}
    disabled={offer.status !== 'Active' || updatingOfferId === offer.name}
    className="w-full py-1.5 flex items-center justify-center gap-1 text-xs font-semibold text-white transition-colors bg-[#ff8b6b] rounded-md hover:bg-[#ff6b4a] disabled:opacity-50 disabled:cursor-not-allowed"
  >
    {holdOfferMutation.isPending && updatingOfferId === offer.name ? (
      <Loader2 className="w-3 h-3 animate-spin" />
    ) : (
      'Hold'
    )}
  </button>
<button
    onClick={() => acceptOfferMutation.mutate(offer.name)}
    disabled={!(offer.status === 'Active' || offer.status === 'On Hold') || updatingOfferId === offer.name}
    className={`w-full py-1.5 flex items-center justify-center gap-1 text-xs font-semibold text-white transition-colors rounded-md disabled:cursor-not-allowed ${
      offer.status === 'Active' || offer.status === 'On Hold'
        ? 'bg-[#00d0b0] hover:bg-[#00b599] disabled:opacity-50'
        : offer.status === 'Accepted'
          ? 'bg-[#00d0b0]'
          : 'bg-gray-600'
    }`}
  >
    {acceptOfferMutation.isPending && updatingOfferId === offer.name ? (
      <Loader2 className="w-3 h-3 animate-spin" />
    ) : offer.status === 'Active' || offer.status === 'On Hold' ? (
      'Accept'
    ) : (
      offer.status
    )}
  </button>
</div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}