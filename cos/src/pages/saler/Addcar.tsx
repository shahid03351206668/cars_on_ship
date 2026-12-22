import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, X } from 'lucide-react';
import toast from 'react-hot-toast'

import {
  useYears,
  useMakes,
  useModels,
  useVariants,
  useModelFeatures,
  useGearboxes,
  useDoorOptions,
  useSeatOptions,
  useFuelTypes,
  useAccelerationRanges,
  useDriveTypes,
  useBootSpaces,
  useColours,
  useVehicleStatuses,
  useEnginePower,
  useETAOptions,
  useBodyTypes,
  useCountries,
  usePorts,
} from '@/hooks/useVehicles';
import CitySelect from '@/components/ui/CitySelect';

import { submitAdWithFiles, updateAdWithFiles, fetchAdForEdit } from '@/api/ad';
import { useCurrencyStore } from '@/store/currency';
import { cleanAmount } from '@/lib/cleanAmount';
import { getMakes, getModels, getYears } from '@/api/frappe-rest-api';
import { claimApiVerification, requestVerification, type FoundCar } from '@/api/auctionVerification';
import AuctionCarLookup from '@/components/ui/AuctionCarLookup';
import { fetchLotImage, useLot } from '@/api/japanAuction';
import VerifySheetDialog, { type VerificationPayment } from '@/components/ui/VerifySheetDialog';
import CarInfoModal from '@/components/ui/CarInfoModal';
import type {
  Gearbox,
  DoorOption,
  SeatOption,
  FuelType,
  AccelerationRange,
  DriveType,
  BootSpace,
  Colour,
  VehicleStatus,
  Variant,
  BodyType
} from '@/api/vehicles';

// ─── Theme ────────────────────────────────────────────────────


// ─── Types ────────────────────────────────────────────────────

interface CarInfo {
  year: string;
  make: string;
  model: string;
  variant: string;
}

interface MediaFile {
  file: File;
  type: 'image' | 'document';
  image_type: 'Interior' | 'Exterior';
  show_on_card?: boolean;
}

const MAX_CARD_PHOTOS = 3;

interface AdditionalInfo {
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
}

interface ContactInfo {
  contactNumber: boolean;
  systemChat: boolean;
  whatsappContact: boolean;
  otherInformation: boolean;
  agreedToTerms: boolean;
}

interface FormData {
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
  toCity: string;
  fromCity: string;
  fromCountry: string;
 toCountry: string;
  auctionReport: File | null;
  video: File | null;
  carInfo: CarInfo;
  mileage: string;
  price: string;
  currency: string;
  exteriorColor: string;
  description: string;
  country: string;
  city: string;
  area: string;
  interiorImages: MediaFile[];
  exteriorImages: MediaFile[];
  vehicleStatus: string;
  eta: string;
  etd: string;
  additionalInfo: AdditionalInfo;
  features: string[];
  contactInfo: ContactInfo;
}

// ─── Constants ────────────────────────────────────────────────

const MAX_IMAGES = 10;
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_VIDEO_SIZE = 100 * 1024 * 1024;
const MAX_AUCTION_REPORT_SIZE = 20 * 1024 * 1024;

const ACCEPTED_AUCTION_REPORT_EXTENSIONS = /\.(pdf|docx?|doc|jpe?g|png)$/i;
const ACCEPTED_AUCTION_REPORT_MIME_TYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
];

// ─── Field-level limits ─────────────────────────────────────────────────────
// Every one of these backs a field that has NO dropdown/options source —
// pure free text (or a plain number), so length/format is the only guard
// rail we can put in front of a bad value before it hits the network.
const MAX_DESCRIPTION_LENGTH = 2000;

const MAX_LOT_NUMBER_LENGTH = 20;

const VIN_LENGTH = 17;
// Standard VIN charset excludes I, O, and Q (too easily confused with
// 1, 0, and 0/D) — same rule most registration authorities enforce.
const VIN_PATTERN = /^[A-HJ-NPR-Z0-9]{17}$/;

const MAX_BOL_NUMBER_LENGTH = 30;
const MAX_BOOKING_NUMBER_LENGTH = 30;

// ISO 6346 shipping container ID: 4 letters (owner code + category id)
// followed by 7 digits (serial + check digit).
const CONTAINER_NUMBER_PATTERN = /^[A-Z]{4}\d{7}$/;

const MAX_VESSEL_NAME_LENGTH = 100;
const MAX_VOYAGE_NUMBER_LENGTH = 20;

const MAX_MILEAGE_DIGITS = 10;
const MAX_REASONABLE_MILEAGE = 2_000_000; // km
const MAX_REASONABLE_PRICE = 1_000_000_000;

const MAX_ENGINE_SIZE_LENGTH = 20;
const MAX_BATTERY_RANGE_LENGTH = 50;
const MAX_CHARGING_TIME_LENGTH = 50;
const MAX_FUEL_CONSUMPTION_LENGTH = 50;
const MAX_CO2_EMISSIONS_LENGTH = 30;
const MAX_TAX_PER_YEAR_LENGTH = 30;

const INITIAL_ADDITIONAL_INFO: AdditionalInfo = {
  gearbox: '',
  engineSize: '',
  doors: '',
  seats: '',
  fuelType: '',
  batteryRange: '',
  chargingTime: '',
  enginePower: '',
  acceleration: '',
  fuelConsumption: '',
  co2Emissions: '',
  taxPerYear: '',
  driveType: '',
  bootSpace: '',
  bodyType: '',
};

const INITIAL_CONTACT_INFO: ContactInfo = {
  contactNumber: false,
  systemChat: false,
  whatsappContact: false,
  otherInformation: false,
  agreedToTerms: false,
};

const INITIAL_FORM_DATA: FormData = {
  lotNumber: '',
  vin: '',
  billOfLandingNumber: '',
  bookingNumber: '',
  containerNumber: '',
  vesselName: '',
  voyageNumber: '',
  fromPort: '',
  toPort: '',
  toCity: '',
  fromCity: '',
  fromCountry: '',
  toCountry: '',
  auctionReport: null,
  video: null,
  carInfo: { year: '', make: '', model: '', variant: '' },
  mileage: '',
  price: '',
  currency: '',
  exteriorColor: '',
  description: '',
  country: '',
  city: '',
  area: '',
  interiorImages: [],
  exteriorImages: [],
  // Defaults to "On Sea" — the common case for a car being listed while
  // still in transit, and no longer a required field (see REQUIRED_FIELDS
  // below), so this also doubles as the fallback if it's never touched.
  vehicleStatus: 'On Sea',
  eta: '',
  etd: '',
  additionalInfo: INITIAL_ADDITIONAL_INFO,
  features: [],
  contactInfo: INITIAL_CONTACT_INFO,
};

// ─── Reusable classes ─────────────────────────────────────────
const labelCls = 'block mb-2 text-sm font-bold text-gray-800';
const fieldCls =
  'w-full px-4 py-2.5 border border-[#999DA5] rounded-lg focus:ring-2 focus:ring-[#FC7844] focus:border-transparent outline-none transition text-[#2E2E2E] placeholder:text-gray-400';
const selectCls =
  'w-full px-4 py-2.5 border border-[#999DA5] rounded-lg focus:ring-2 focus:ring-[#FC7844] focus:border-transparent outline-none appearance-none bg-white cursor-pointer';
const req = <span className="text-[#FC7844]">*</span>;

// Native <select> elements don't support ::placeholder, so the "Select…"
// text is just the first empty-value <option>. To make it match the
// gray-400 placeholder color used on text inputs, we toggle the select's
// own text color based on whether a value has been chosen yet.
const selectTextCls = (value: string) =>
  value ? 'text-[#2E2E2E]' : 'text-gray-400';

// ─── Info icon with hover tooltip ───────────────────────────────
// Now sits INLINE next to the field (as a flex sibling with shrink-0)
// instead of being pulled outside the parent with negative positioning.
// That was the root cause of the mobile overflow: on narrow viewports
// there's no room to the right of the box, so the icon either got
// clipped by the card's overflow-hidden or pushed past the screen edge.
// Sized down slightly (w-4/h-4) and the tooltip is anchored so it can
// never push past the right edge of the viewport either.
function InfoIcon({ tooltip }: { tooltip: string }) {
  return (
    <span className="relative flex items-center justify-center w-4 h-4 text-[10px] italic text-gray-400 border border-[#999DA5] rounded-full shrink-0 cursor-help group/tip">
      i
      <span
        role="tooltip"
        className="pointer-events-none absolute bottom-full right-0 mb-2 w-48 max-w-[80vw] rounded-md bg-gray-800 px-3 py-2 text-xs font-normal not-italic leading-snug text-white opacity-0 shadow-lg transition-opacity duration-150 group-hover/tip:opacity-100 z-20 sm:left-1/2 sm:right-auto sm:w-52 sm:-translate-x-1/2"
      >
        {tooltip}
        <span className="absolute right-2 top-full border-4 border-transparent border-t-gray-800 sm:left-1/2 sm:right-auto sm:-translate-x-1/2" />
      </span>
    </span>
  );
}

// Shared green check — same mark already used for the Car Info field,
// now reused for every required field once it's been filled in.
function CheckIcon() {
  return (
    <svg className="w-5 h-5 text-green-500 shrink-0" fill="currentColor" viewBox="0 0 20 20">
      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
    </svg>
  );
}

// Every field this form validates — required ones and the free-text
// fields that only have a format/length constraint.
type FieldName =
  | 'lotNumber' | 'vin' | 'billOfLandingNumber' | 'bookingNumber' | 'containerNumber'
  | 'vesselName' | 'voyageNumber' | 'auctionReport' | 'carInfo' | 'mileage' | 'price'
  | 'description' | 'vehicleStatus' | 'eta' | 'toCountry' | 'engineSize' | 'batteryRange' | 'chargingTime'
  | 'enginePower' | 'fuelConsumption' | 'co2Emissions' | 'taxPerYear' | 'agreedToTerms';

// The subset that must have a value before the ad can be submitted —
// these also get a green check once filled in. Everything else in
// FieldName is an otherwise-optional field with a format/length rule.
const REQUIRED_FIELDS: FieldName[] = ['carInfo', 'toCountry', 'agreedToTerms'];

// Visual top-to-bottom order fields appear in the form — used so "jump to
// the first error" always lands on whichever one the user would actually
// reach first while scrolling, not just whichever happened to be checked
// first in validateForm.
const FIELD_ORDER: FieldName[] = [
  'lotNumber', 'vin', 'billOfLandingNumber', 'bookingNumber', 'containerNumber',
  'vesselName', 'voyageNumber', 'auctionReport', 'carInfo', 'mileage', 'price',
  'description', 'vehicleStatus', 'eta', 'toCountry', 'engineSize', 'batteryRange', 'chargingTime',
  'enginePower', 'fuelConsumption', 'co2Emissions', 'taxPerYear', 'agreedToTerms',
];

// How long the extra "just scrolled here" ring stays on top of the
// steady red border — comfortably over the requested 1 second.
const FLASH_DURATION_MS = 1500;

// ─── Cancel confirmation dialog ─────────────────────────────────
// Same visual pattern as the confirm dialogs elsewhere in the app
// (e.g. BuyerMyOffer.tsx's CancelOfferDialog) — a styled replacement for
// window.confirm(), not a plain browser prompt.
function CancelAddCarDialog({
  open,
  onStay,
  onDashboard,
}: {
  open: boolean;
  onStay: () => void;
  onDashboard: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      onClick={onStay}
    >
      <div
        className="relative w-full max-w-[400px] bg-white rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onStay}
          className="absolute z-10 flex items-center justify-center w-8 h-8 text-gray-400 rounded-full top-3 right-3 hover:bg-gray-100 hover:text-gray-600 transition-colors"
          aria-label="Close dialog"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex flex-col items-center gap-4 px-6 pt-8 pb-6 text-center">
          <div className="flex items-center justify-center w-12 h-12 rounded-full bg-orange-50">
            <AlertTriangle className="w-6 h-6 text-[#FC7844]" />
          </div>

          <div>
            <h3 className="text-base font-semibold text-gray-900">Leave this page?</h3>
            <p className="mt-1.5 text-sm text-gray-500">
              This listing hasn't been submitted yet — anything you've entered will be lost if you leave now.
            </p>
          </div>

          <div className="flex w-full gap-3 mt-2">
            <button
              onClick={onStay}
              className="flex-1 h-10 text-sm font-medium text-gray-700 transition-colors bg-gray-100 rounded-xl hover:bg-gray-200"
            >
              Stay
            </button>
            <button
              onClick={onDashboard}
              className="flex-1 h-10 text-sm font-semibold text-white transition-colors bg-[#FC7844] rounded-xl hover:bg-[#E8632F]"
            >
              Dashboard
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Edit mode: turn the saved Ad back into form state ────────

type AdDoc = Record<string, unknown> & { name: string };

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const flag = (v: unknown) => v === 1 || v === true || v === '1';

function formDataFromAd(ad: AdDoc): FormData {
  const features = Array.isArray(ad.ad_features)
    ? (ad.ad_features as { features?: string }[]).map((r) => str(r.features)).filter(Boolean)
    : [];

  return {
    ...INITIAL_FORM_DATA,
    lotNumber: str(ad.lot_number),
    vin: str(ad.vin),
    billOfLandingNumber: str(ad.bill_of_landing_number),
    bookingNumber: str(ad.booking_number),
    containerNumber: str(ad.container_number),
    vesselName: str(ad.vessel_name),
    voyageNumber: str(ad.voyage_number),
    fromPort: str(ad.from_port),
    toPort: str(ad.to_port),
    toCity: str(ad.to_city),
    fromCity: str(ad.from_city),
    fromCountry: str(ad.from_country),
    toCountry: str(ad.to_country),
    carInfo: { year: str(ad.year), make: str(ad.make), model: str(ad.model), variant: str(ad.variant) },
    mileage: str(ad.mileage),
    price: str(ad.price),
    currency: str(ad.currency) || 'PKR',
    exteriorColor: str(ad.colour),
    description: str(ad.description),
    vehicleStatus: str(ad.vehicle_status) || INITIAL_FORM_DATA.vehicleStatus,
    eta: str(ad.eta),
    etd: str(ad.etd),
    additionalInfo: {
      ...INITIAL_ADDITIONAL_INFO,
      gearbox: str(ad.gearbox),
      engineSize: str(ad.engine_size),
      doors: str(ad.doors),
      seats: str(ad.seats),
      fuelType: str(ad.fuel_type),
      batteryRange: str(ad.battery_range),
      chargingTime: str(ad.charging_time),
      enginePower: str(ad.engine_power),
      acceleration: str(ad.acceleration),
      fuelConsumption: str(ad.fuel_consumption),
      co2Emissions: str(ad.co2_emissions),
      taxPerYear: str(ad.tax_per_year),
      driveType: str(ad.drive_type),
      bootSpace: str(ad.boot_space),
      bodyType: str(ad.body_type),
    },
    features,
    contactInfo: {
      contactNumber: flag(ad.show_contact_number),
      systemChat: flag(ad.enable_system_chat),
      whatsappContact: flag(ad.enable_whatsapp_contact),
      otherInformation: flag(ad.show_other_contact_information),
      // The seller already accepted the terms when posting the ad.
      agreedToTerms: true,
    },
    personalCar: flag(ad.personal_car),
  };
}

// Small "Show on card" switch sitting on a photo thumbnail.
function CardToggle({ active, onClick }: { active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={active ? 'Shown on the car card' : 'Show this photo on the car card'}
      className={`absolute bottom-1 left-1 z-10 rounded px-1.5 py-0.5 text-[10px] font-medium shadow-sm transition ${
        active ? 'bg-[#FC7844] text-white' : 'bg-white text-black hover:bg-gray-100'
      }`}
    >
      {active ? '★ On card' : '☆ Show on card'}
    </button>
  );
}

// ─── Main Component ───────────────────────────────────────────

export default function Addcar() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  // /seller/addcar?edit=<ad name> opens the form pre-filled to EDIT that ad.
  const [searchParams] = useSearchParams();
  const editName = searchParams.get('edit');
  const isEditing = !!editName;
  // ── State ────────────────────────────────────────────────────
  const [formData, setFormData] = useState<FormData>(INITIAL_FORM_DATA);
  // "main" = the full importer listing; "personal" = the short form for a
  // seller's own, already-landed car (same state, fewer fields).
  // The personal-car form is opened from elsewhere with /seller/addcar?type=personal
  // (or by editing a personal ad); the full form is the default.
  const [mode, setMode] = useState<'main' | 'personal'>(
    searchParams.get('type') === 'personal' ? 'personal' : 'main'
  );
  // "Ask for Price" is only a form switch (no field on the Ad): the price field
  // is hidden and the ad is saved with a price of 0.
  const [askForPrice, setAskForPrice] = useState(false);
  const viewerCurrency = useCurrencyStore((s) => s.currency); // the poster's currency: their profile country, else the browser's guess
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedCarInfo, setSelectedCarInfo] = useState<string>('');
  // Photos already on the ad being edited (the seller can drop some).
  const [existingImages, setExistingImages] = useState<{ image: string; image_type?: 'Interior' | 'Exterior'; show_on_card?: 0 | 1 }[]>([]);
  const [loadedEditFor, setLoadedEditFor] = useState<string | null>(null);
  // The car found in the auction service (auction house + date + lot number). When it has an auction sheet the ad is
  // verified for free and the "Verified Auction Sheet" box is ticked and locked.
  const [foundCar, setFoundCar] = useState<FoundCar | null>(null);
  // The seller's own tick on the "Verified Auction Sheet" box (an ordinary ad): saving then asks for the verification fee.
  const [wantsVerification, setWantsVerification] = useState(false);
  const [showVerifyDialog, setShowVerifyDialog] = useState(false);
  // The ad being edited: already verified (or waiting to be) means the box is ticked and locked.
  const [adVerification, setAdVerification] = useState<{ verified: boolean; status: string }>({ verified: false, status: '' });

  const editQuery = useQuery({
    queryKey: ['ad-edit', editName],
    queryFn: () => fetchAdForEdit(editName as string),
    enabled: isEditing,
    staleTime: 0,
    gcTime: 0,
  });
  const editDoc = editQuery.data;
  if (editDoc && loadedEditFor !== editDoc.name) {
    setLoadedEditFor(editDoc.name);
    const filled = formDataFromAd(editDoc);
    setFormData(filled);
    setAskForPrice(!Number(editDoc.price));
    setAdVerification({ verified: flag(editDoc.verified_auction_sheet), status: str(editDoc.verification_status) });
    // A personal car opens in the short personal form, any other ad in the full form.
    setMode(filled.personalCar ? 'personal' : 'main');
    setSelectedCarInfo(
      `${filled.carInfo.year} ${filled.carInfo.make} ${filled.carInfo.model} ${filled.carInfo.variant || ''}`
    );
    setExistingImages(
      Array.isArray(editDoc.vehicle_images)
        ? (editDoc.vehicle_images as { image?: string; image_type?: 'Interior' | 'Exterior'; show_on_card?: 0 | 1 }[])
            .filter((r) => !!r.image)
            .map((r) => ({ image: r.image as string, image_type: r.image_type, show_on_card: r.show_on_card ? (1 as const) : (0 as const) }))
        : []
    );
  }
  const [mediaErrors, setMediaErrors] = useState<string[]>([]);
  const [videoError, setVideoError] = useState<string>('');
  // Upload warnings (too many / too big / wrong type) vanish after 2 seconds.
  const mediaErrorTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const videoErrorTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const showMediaErrors = (errors: string[]) => {
    clearTimeout(mediaErrorTimer.current);
    setMediaErrors(errors);
    if (errors.length > 0) mediaErrorTimer.current = setTimeout(() => setMediaErrors([]), 2000);
  };
  const showVideoError = (message: string) => {
    clearTimeout(videoErrorTimer.current);
    setVideoError(message);
    if (message) videoErrorTimer.current = setTimeout(() => setVideoError(''), 2000);
  };
  const [searchFeatures, setSearchFeatures] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  // Tracks the last-seen Engine Power options list (see the render-time
  // reset logic further down, right after enginePowerOptions is derived).
  const [prevEnginePowerOptionsKey, setPrevEnginePowerOptionsKey] = useState('');
  // Only starts showing red borders/messages once the user has actually
  // tried to save — so a freshly-opened form doesn't look broken before
  // they've touched anything.
  const [submitAttempted, setSubmitAttempted] = useState(false);
  // Which field (if any) should show the brief "just scrolled you here"
  // highlight right now, on top of its steady red border.
  const [flashField, setFlashField] = useState<FieldName | null>(null);
  const flashTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // A <button> nested inside the upload <label> intercepts its own click
  // instead of letting it bubble to the label's "activate the associated
  // control" behavior, so clicking the button did nothing. These refs let
  // each button open its file input directly.
  const exteriorInputRef = useRef<HTMLInputElement>(null);
  const interiorInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const personalMediaInputRef = useRef<HTMLInputElement>(null);

  // Live-recomputed on every change so a red border clears the moment the
  // field is fixed, without waiting for another Save click. Mirrors every
  // check validateForm runs, so the toast text and the inline/field-level
  // feedback can never drift out of sync with each other.
  const fieldErrors = useMemo<Partial<Record<FieldName, string>>>(() => {
    const e: Partial<Record<FieldName, string>> = {};

    // ── Required fields ──
    // Auction Report and Vehicle Status are both optional now — neither
    // gets an entry here, so they never block submission.
    if (!formData.carInfo.year || !formData.carInfo.make || !formData.carInfo.model) {
      e.carInfo = 'Please select the car info (year, make, and model)';
    }
    if (!formData.toCountry) e.toCountry = 'Please select the To Country';
    if (!formData.contactInfo.agreedToTerms) e.agreedToTerms = 'You must confirm you have legal rights to upload';

    // ── Free-text fields with no dropdown/options source — only a
    // length or format constraint to lean on. ──
    if (formData.lotNumber.length > MAX_LOT_NUMBER_LENGTH) {
      e.lotNumber = `Lot Number can be at most ${MAX_LOT_NUMBER_LENGTH} characters`;
    }
    if (formData.vin && !VIN_PATTERN.test(formData.vin)) {
      e.vin = `VIN must be exactly ${VIN_LENGTH} characters (letters and numbers, no I/O/Q)`;
    }
    if (formData.billOfLandingNumber.length > MAX_BOL_NUMBER_LENGTH) {
      e.billOfLandingNumber = `Bill of Lading Number can be at most ${MAX_BOL_NUMBER_LENGTH} characters`;
    }
    if (formData.bookingNumber.length > MAX_BOOKING_NUMBER_LENGTH) {
      e.bookingNumber = `Booking Number can be at most ${MAX_BOOKING_NUMBER_LENGTH} characters`;
    }
    if (formData.containerNumber && !CONTAINER_NUMBER_PATTERN.test(formData.containerNumber)) {
      e.containerNumber = 'Container Number must be 4 letters followed by 7 digits (e.g. ABCU1234567)';
    }
    if (formData.vesselName.length > MAX_VESSEL_NAME_LENGTH) {
      e.vesselName = `Vessel Name can be at most ${MAX_VESSEL_NAME_LENGTH} characters`;
    }
    if (formData.voyageNumber.length > MAX_VOYAGE_NUMBER_LENGTH) {
      e.voyageNumber = `Voyage Number can be at most ${MAX_VOYAGE_NUMBER_LENGTH} characters`;
    }
    if (formData.mileage) {
      const n = Number(formData.mileage);
      if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) {
        e.mileage = 'Mileage must be a valid positive whole number';
      } else if (formData.mileage.length > MAX_MILEAGE_DIGITS) {
        e.mileage = `Mileage can be at most ${MAX_MILEAGE_DIGITS} digits`;
      } else if (n > MAX_REASONABLE_MILEAGE) {
        e.mileage = `Mileage looks too high (max ${MAX_REASONABLE_MILEAGE.toLocaleString()} km)`;
      }
    }
    if (!askForPrice && formData.price) {
      const n = Number(formData.price);
      if (!Number.isFinite(n) || n < 0) {
        e.price = 'Price must be a valid positive number';
      } else if (n > MAX_REASONABLE_PRICE) {
        e.price = 'Price looks too high — please double-check the value';
      }
    }
    if (formData.description.length > MAX_DESCRIPTION_LENGTH) {
      e.description = `Description can be at most ${MAX_DESCRIPTION_LENGTH} characters`;
    }
    if (formData.additionalInfo.engineSize.length > MAX_ENGINE_SIZE_LENGTH) {
      e.engineSize = `Engine Size can be at most ${MAX_ENGINE_SIZE_LENGTH} characters`;
    }
    if (formData.additionalInfo.batteryRange.length > MAX_BATTERY_RANGE_LENGTH) {
      e.batteryRange = `Battery Range can be at most ${MAX_BATTERY_RANGE_LENGTH} characters`;
    }
    if (formData.additionalInfo.chargingTime.length > MAX_CHARGING_TIME_LENGTH) {
      e.chargingTime = `Charging Time can be at most ${MAX_CHARGING_TIME_LENGTH} characters`;
    }
    if (formData.additionalInfo.fuelConsumption.length > MAX_FUEL_CONSUMPTION_LENGTH) {
      e.fuelConsumption = `Fuel Consumption can be at most ${MAX_FUEL_CONSUMPTION_LENGTH} characters`;
    }
    if (formData.additionalInfo.co2Emissions.length > MAX_CO2_EMISSIONS_LENGTH) {
      e.co2Emissions = `CO2 Emissions can be at most ${MAX_CO2_EMISSIONS_LENGTH} characters`;
    }
    if (formData.additionalInfo.taxPerYear.length > MAX_TAX_PER_YEAR_LENGTH) {
      e.taxPerYear = `Tax Per Year can be at most ${MAX_TAX_PER_YEAR_LENGTH} characters`;
    }

    return e;
  }, [formData, askForPrice]);

  const hasError = (field: FieldName) => submitAttempted && !!fieldErrors[field];
  const isValid = (field: FieldName) => REQUIRED_FIELDS.includes(field) && !fieldErrors[field];

  // Red border while the field is invalid, plus a stronger ring for
  // FLASH_DURATION_MS right after we scroll to it — so a non-technical
  // user can't miss which field caused the error.
  const fieldErrorCls = (field: FieldName) => {
    if (!hasError(field)) return '';
    return flashField === field
      ? 'border-red-500 ring-4 ring-red-400 ring-offset-1'
      : 'border-red-500';
  };

  const scrollToAndFlash = (field: FieldName) => {
    document.querySelector(`[data-field="${field}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (flashTimeoutRef.current) clearTimeout(flashTimeoutRef.current);
    setFlashField(field);
    flashTimeoutRef.current = setTimeout(() => setFlashField(null), FLASH_DURATION_MS);
  };

  // ── API Hooks ─────────────────────────────────────────────────
  const yearsQuery = useYears();
  const makesQuery = useMakes();
  const modelsQuery = useModels(formData.carInfo.year ? formData.carInfo.make : undefined);
  const variantsQuery = useVariants(formData.carInfo.model, formData.carInfo.year);
  const coloursQuery = useColours();
  const vehicleStatusesQuery = useVehicleStatuses();
  const gearboxesQuery = useGearboxes();
  const doorsQuery = useDoorOptions();
  const seatsQuery = useSeatOptions();
  const fuelTypesQuery = useFuelTypes();
  const accelerationRangesQuery = useAccelerationRanges();
  const driveTypesQuery = useDriveTypes();
  const bootSpacesQuery = useBootSpaces();
  const bodyTypesQuery = useBodyTypes();
  const etaOptionsQuery = useETAOptions();
  const allEnginePowerQuery = useEnginePower();
  const countriesQuery = useCountries();
  // Ports are filtered by the chosen country; nothing loads until one is picked.
  const fromPortsQuery = usePorts(formData.fromCountry);
  const toPortsQuery = usePorts(formData.toCountry);

  // ── Derived Data ──────────────────────────────────────────────
  const years = yearsQuery.data?.map(y => ({ ...y, year: y.year.toString() })) ?? [];
  const makes = makesQuery.data ?? [];
  const models = modelsQuery.data ?? [];
  const variants = variantsQuery.data ?? [];
  const colours = coloursQuery.data ?? [];
  const vehicleStatuses = vehicleStatusesQuery.data ?? [];
  // The status records are matched by meaning, not exact spelling ("At Sea" /
  // "On Sea"): the main form is always a car at sea, the personal form always
  // a car that has already landed.
  const seaStatus = vehicleStatuses.find((v: VehicleStatus) => /sea/i.test(v.name))?.name ?? 'At Sea';
  const landedStatus = vehicleStatuses.find((v: VehicleStatus) => /landed/i.test(v.name))?.name ?? 'Landed';

  // Engine Power and Features are both now driven entirely by whichever
  // Variant(s) match the selected Year + Make + Model — engine_power is a
  // plain field on Variant (one value each), and `variants` here is
  // already scoped to the chosen Model+Year (useVariants(model, year)
  // above). Neither shows anything until Year, Make, AND Model are all
  // picked — no more generic "every value in the whole doctype" fallback.
  const hasYearMakeModel = !!(formData.carInfo.year && formData.carInfo.make && formData.carInfo.model);
  const selectedVariantDoc = variants.find((v: Variant) => v.name === formData.carInfo.variant);

  // Powers set on the matching Variant(s); when the chosen Year/Make/Model/
  // Variant has none recorded, every Engine Power is offered instead.
  const variantEnginePowers = !hasYearMakeModel
    ? []
    : formData.carInfo.variant
      ? (selectedVariantDoc?.engine_power ? [selectedVariantDoc.engine_power] : [])
      : Array.from(new Set(
          variants
            .map((v: Variant) => v.engine_power)
            .filter((v: string | undefined): v is string => !!v)
        ));
  const enginePowerOptions: string[] =
    variantEnginePowers.length > 0
      ? variantEnginePowers
      : (allEnginePowerQuery.data ?? []).map((e: { name: string }) => e.name);

  // Clears an already-chosen Engine Power if it stops being a valid
  // option — e.g. the variant changed to one with a different (or no)
  // engine power. Adjusted during render (React's documented alternative
  // to an effect for "reset state when some other value changes") rather
  // than in a useEffect, and keyed off the actual computed options list
  // (not just the variant) so it re-checks correctly once the async
  // variants query resolves, not only at the moment the variant itself
  // changes.
  const enginePowerOptionsKey = enginePowerOptions.join('|');
  if (enginePowerOptionsKey !== prevEnginePowerOptionsKey) {
    setPrevEnginePowerOptionsKey(enginePowerOptionsKey);
    if (formData.additionalInfo.enginePower && !enginePowerOptions.includes(formData.additionalInfo.enginePower)) {
      setFormData((prev) => ({ ...prev, additionalInfo: { ...prev.additionalInfo, enginePower: '' } }));
    }
  }

  // Features belong to the Model (its `features` child table), not the Variant:
  // they appear as soon as a model is chosen.
  const { data: features } = useModelFeatures(formData.carInfo.model);

  const gearboxes = gearboxesQuery.data ?? [];
  const doors = doorsQuery.data ?? [];
  const seats = seatsQuery.data ?? [];
  const fuelTypes = fuelTypesQuery.data ?? [];
  const accelerationRanges = accelerationRangesQuery.data ?? [];
  const driveTypes = driveTypesQuery.data ?? [];
  const bootSpaces = bootSpacesQuery.data ?? [];
  const bodyTypes = bodyTypesQuery.data ?? [];
  const etaOptions = etaOptionsQuery.data ?? [];
  const countryList = countriesQuery.data ?? [];
  const fromPorts = formData.fromCountry ? fromPortsQuery.data ?? [] : [];
  const toPorts = formData.toCountry ? toPortsQuery.data ?? [] : [];

  const filteredFeatures = features.filter((feature) =>
    feature.toLowerCase().includes(searchFeatures.toLowerCase())
  );

  // ── Car Info Handlers ─────────────────────────────────────────
  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  // ── VIN: uppercase, strip characters outside the valid VIN charset
  // (I/O/Q excluded), and hard-cap at 17 while typing — validateForm
  // still checks the full pattern in case of a short paste. ──
  const handleVinChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value
      .toUpperCase()
      .replace(/[^A-HJ-NPR-Z0-9]/g, '')
      .slice(0, VIN_LENGTH);
    setFormData((prev) => ({ ...prev, vin: value }));
  };

  // ── Container Number: uppercase, letters/digits only, capped at the
  // ISO 6346 length (4 letters + 7 digits = 11 chars). ──
  const handleContainerNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 11);
    setFormData((prev) => ({ ...prev, containerNumber: value }));
  };

  // ── Mileage: digits only, capped at MAX_MILEAGE_DIGITS. ──
  const handleMileageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, MAX_MILEAGE_DIGITS);
    setFormData((prev) => ({ ...prev, mileage: digits }));
  };

  const handleCarInfoChange = (field: string, value: string) => {
    setFormData((prev) => ({
      ...prev,
      carInfo: { ...prev.carInfo, [field]: value },
    }));
  };

  // Same shape of check as handleImageUpload/handleVideoChange below —
  // catches oversized/wrong-format files instantly, client-side, before
  // they ever reach the network.
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_AUCTION_REPORT_SIZE) {
      toast.error(
        `"${file.name}" is too large. The auction report must be under ${MAX_AUCTION_REPORT_SIZE / (1024 * 1024)}MB.`,
        { duration: 2000 }
      );
      e.target.value = '';
      return;
    }

    const isAcceptedType =
      ACCEPTED_AUCTION_REPORT_MIME_TYPES.includes(file.type) ||
      ACCEPTED_AUCTION_REPORT_EXTENSIONS.test(file.name);

    if (!isAcceptedType) {
      toast.error(`"${file.name}" isn't a supported file type. Please upload a PDF, Word document, JPG or PNG.`, { duration: 2000 });
      e.target.value = '';
      return;
    }

    setFormData((prev) => ({ ...prev, auctionReport: file }));
  };

  const handleCarInfoSelect = (carInfo: CarInfo) => {
    setFormData((prev) => ({ ...prev, carInfo }));
    setSelectedCarInfo(`${carInfo.year} ${carInfo.make} ${carInfo.model} ${carInfo.variant || ''}`);
    setIsModalOpen(false);
  };

  // ── Fill the form from the car found in the auction service ────
  // Names are compared without case, spaces or punctuation ("MERCEDES BENZ" = "Mercedes-Benz"). A value with no match on
  // our side is left empty for the seller to pick.
  const applyFoundCar = async (car: FoundCar) => {
    const norm = (v: string) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const pick = (list: { name: string }[], value: string) => {
      const n = norm(value);
      return n ? list.find((o) => norm(o.name) === n)?.name ?? '' : '';
    };
    setFoundCar(car);
    setWantsVerification(false);

    let make = '';
    let model = '';
    let year = '';
    try {
      const allMakes = await queryClient.ensureQueryData({ queryKey: ['makes'], queryFn: getMakes });
      make = pick(allMakes, car.make);
      if (make) {
        const makeModels = await queryClient.ensureQueryData({ queryKey: ['models', make], queryFn: () => getModels(make) });
        model = pick(makeModels, car.model);
      }
      const allYears = await queryClient.ensureQueryData({ queryKey: ['years'], queryFn: getYears });
      year = allYears.map((y) => String(y.year)).find((y) => y === String(car.year)) ?? '';
    } catch {
      // the reference lists could not be loaded: the seller picks the car info themselves
    }
    const carInfoMatched = !!(make && model && year);

    const gear = /^(a|f?at|iat|cvt|dct)/i.test(car.transmission)
      ? gearboxes.find((g: Gearbox) => /auto|cvt/i.test(g.name))?.name ?? ''
      : /^m/i.test(car.transmission)
        ? gearboxes.find((g: Gearbox) => /manual/i.test(g.name))?.name ?? ''
        : '';
    const fuel = pick(fuelTypes, car.fuel);
    const drive = pick(driveTypes, car.drive);
    const colour = pick(colours, car.colour) || colours.find((c: Colour) => norm(car.colour) && norm(c.name).includes(norm(car.colour)))?.name || '';

    setFormData((prev) => ({
      ...prev,
      lotNumber: String(car.lot_number || prev.lotNumber).slice(0, MAX_LOT_NUMBER_LENGTH),
      carInfo: carInfoMatched ? { year, make, model, variant: '' } : prev.carInfo,
      mileage: car.mileage ? String(car.mileage).slice(0, MAX_MILEAGE_DIGITS) : prev.mileage,
      exteriorColor: colour || prev.exteriorColor,
      additionalInfo: {
        ...prev.additionalInfo,
        gearbox: gear || prev.additionalInfo.gearbox,
        fuelType: fuel || prev.additionalInfo.fuelType,
        driveType: drive || prev.additionalInfo.driveType,
        engineSize: car.engine_cc ? `${car.engine_cc} cc` : prev.additionalInfo.engineSize,
      },
    }));
    if (carInfoMatched) setSelectedCarInfo(`${year} ${make} ${model}`);

    if (carInfoMatched) {
      toast.success(
        car.has_auction_sheet ? 'Car found. Its details were filled in and the auction sheet is verified.' : 'Car found. Its details were filled in.',
        { duration: 2500 }
      );
    } else {
      toast.success(
        `Car found: ${car.year} ${car.make} ${car.model}. Please pick it in Car Info (we could not match it to our list).`,
        { duration: 2500 }
      );
    }
  };

  // ── "Post Car" from My Bids > Winning Bids: /seller/addcar?lot=<lot id> ──
  // The won car is read from the auction service and the form is filled exactly as if it had been found with the search
  // above. It waits for the option lists (colours, gearboxes...) so every value can be matched.
  const postedLotId = !isEditing && mode === 'main' ? searchParams.get('lot') ?? undefined : undefined;
  const postedLot = useLot(postedLotId);
  const [postedApplied, setPostedApplied] = useState('');
  const listsReady = !coloursQuery.isLoading && !gearboxesQuery.isLoading && !fuelTypesQuery.isLoading && !driveTypesQuery.isLoading && !countriesQuery.isLoading;
  useEffect(() => {
    const lot = postedLot.data;
    if (!lot || !listsReady || postedApplied === lot.lot_id) return;
    setPostedApplied(lot.lot_id);
    void applyFoundCar({
      lot_id: lot.lot_id,
      auction_house: lot.auction_house,
      auction_date: lot.auction_date,
      lot_number: lot.lot_number,
      make: lot.make,
      model: lot.model,
      year: lot.year,
      grade: lot.grade,
      mileage: lot.mileage,
      colour: lot.color,
      body: lot.body,
      chassis_number: lot.chassis_number,
      transmission: lot.transmission,
      fuel: lot.fuel,
      engine_cc: lot.engine_cc,
      drive: lot.drive,
      has_auction_sheet: !!lot.auction_sheet,
      auction_sheet: lot.auction_sheet?.big ?? '',
    });

    // The rest of the lot's details that the search path does not carry.
    const notes = [
      lot.grade && `Grade: ${lot.grade}`,
      lot.rate && `Auction grade: ${lot.rate}${lot.rate_ext ? ` (exterior ${lot.rate_ext}` : ''}${lot.rate_ext && lot.interior_rate ? `, interior ${lot.interior_rate})` : lot.rate_ext ? ')' : ''}`,
      lot.body && `Chassis code: ${lot.body}`,
      lot.equipment && `Equipment: ${lot.equipment}`,
      lot.notes && `Auction notes: ${lot.notes}`,
    ].filter(Boolean).join('\n');
    const japan = countryList.find((c) => c.name.toLowerCase() === 'japan')?.name ?? '';
    setFormData((prev) => ({
      ...prev,
      description: prev.description || notes.slice(0, MAX_DESCRIPTION_LENGTH),
      vin: prev.vin || (/^[A-HJ-NPR-Z0-9]{17}$/i.test(lot.chassis_number) ? lot.chassis_number.toUpperCase() : ''),
      fromCountry: prev.fromCountry || japan,
    }));

    // Every photo goes into Exterior Images and the auction sheet into the Auction Report box. The pictures are fetched
    // through our server as real files, so they are uploaded with the ad like any picture the seller picked.
    void (async () => {
      const [sheet, ...photos] = await Promise.all([
        lot.auction_sheet ? fetchLotImage(lot.lot_id, 'sheet', `auction-sheet-${lot.lot_number}`) : Promise.resolve(null),
        ...lot.photos.slice(0, MAX_IMAGES).map((_, i) => fetchLotImage(lot.lot_id, i, `lot-${lot.lot_number}-${i + 1}`)),
      ]);
      const usable = photos.filter((f): f is File => !!f && f.size <= MAX_FILE_SIZE);
      const sheetOk = !!sheet && sheet.size <= MAX_AUCTION_REPORT_SIZE;
      setFormData((prev) => ({
        ...prev,
        exteriorImages: usable.length ? usable.map((file) => ({ file, type: 'image' as const, image_type: 'Exterior' as const })) : prev.exteriorImages,
        auctionReport: sheetOk ? sheet : prev.auctionReport,
      }));
      const wanted = lot.photos.slice(0, MAX_IMAGES).length + (lot.auction_sheet ? 1 : 0);
      const got = usable.length + (sheetOk ? 1 : 0);
      if (got < wanted) toast.error(`${got} of ${wanted} pictures could be added. Please add the rest yourself.`, { duration: 2500 });
      else if (got) toast.success(`${usable.length} photo${usable.length === 1 ? '' : 's'}${sheetOk ? ' and the auction sheet' : ''} added.`, { duration: 2500 });
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [postedLot.data, listsReady]);
  useEffect(() => {
    if (postedLot.isError) toast.error('That car could not be loaded. Use the search above to find it.', { duration: 2500 });
  }, [postedLot.isError]);

  const handleClearCarInfo = () => {
    setSelectedCarInfo('');
    setFormData((prev) => ({
      ...prev,
      carInfo: { year: '', make: '', model: '', variant: '' },
    }));
  };

  // ── Image Upload Handlers ─────────────────────────────────────
// ── Image Upload Handlers ─────────────────────────────────────
const handleImageUpload = (
  e: React.ChangeEvent<HTMLInputElement>,
  image_type: 'Interior' | 'Exterior'
) => {
  const files = e.target.files;
  if (!files) return;

  const field = image_type === 'Interior' ? 'interiorImages' : 'exteriorImages';
  const existingCount =
    formData[field].length + existingImages.filter((r) => r.image_type === image_type).length;
  const newErrors: string[] = [];
  const acceptedFiles: MediaFile[] = [];
  let overLimitCount = 0;
  let availableSlots = MAX_IMAGES - existingCount;

  Array.from(files).forEach((file) => {
    if (file.size > MAX_FILE_SIZE) {
      newErrors.push(`${file.name} exceeds 5MB limit`);
      return;
    }
    if (!file.type.startsWith('image/')) {
      newErrors.push(`${file.name} is not a supported image type`);
      return;
    }
    if (availableSlots <= 0) {
      overLimitCount++;
      return;
    }
    acceptedFiles.push({ file, type: 'image', image_type });
    availableSlots--;
  });

  if (overLimitCount > 0) {
    newErrors.push(
      `You can upload up to ${MAX_IMAGES} images at once — ${overLimitCount} extra image${overLimitCount > 1 ? 's were' : ' was'} skipped.`
    );
  }

  // Commit whatever actually passed validation, regardless of whether
  // OTHER files in the same selection failed. Previously a single
  // oversized/over-limit file in the batch discarded every valid file
  // along with it, which is why the error text ("X not added") never
  // matched what was actually on screen — nothing was added, not just X.
  if (acceptedFiles.length > 0) {
    setFormData((prev) => ({
      ...prev,
      [field]: [...prev[field], ...acceptedFiles],
    }));
  }
  showMediaErrors(newErrors);

  e.target.value = '';
};


  const removeImageFile = (index: number, image_type: 'Interior' | 'Exterior') => {
    const field = image_type === 'Interior' ? 'interiorImages' : 'exteriorImages';
    setFormData((prev) => ({
      ...prev,
      [field]: prev[field].filter((_, i) => i !== index),
    }));
  };

  // ── "Show on card": up to 3 photos the seller picks for the car card ──
  const cardPhotoCount =
    existingImages.filter((r) => r.show_on_card).length +
    formData.exteriorImages.filter((f) => f.show_on_card).length +
    formData.interiorImages.filter((f) => f.show_on_card).length;

  const canAddCardPhoto = () => {
    if (cardPhotoCount >= MAX_CARD_PHOTOS) {
      toast.error(`You can show up to ${MAX_CARD_PHOTOS} photos on the car card`, { duration: 2000 });
      return false;
    }
    return true;
  };

  const toggleNewCardPhoto = (index: number, image_type: 'Interior' | 'Exterior') => {
    const field = image_type === 'Interior' ? 'interiorImages' : 'exteriorImages';
    if (!formData[field][index]?.show_on_card && !canAddCardPhoto()) return;
    setFormData((prev) => ({
      ...prev,
      [field]: prev[field].map((f, i) => (i === index ? { ...f, show_on_card: !f.show_on_card } : f)),
    }));
  };

  const toggleExistingCardPhoto = (index: number) => {
    if (!existingImages[index]?.show_on_card && !canAddCardPhoto()) return;
    setExistingImages((prev) =>
      prev.map((r, i) => (i === index ? { ...r, show_on_card: r.show_on_card ? 0 : 1 } : r))
    );
  };

  // ── Video Upload Handler ──────────────────────────────────────
  const handleVideoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_VIDEO_SIZE) {
      showVideoError('Video file must be under 100MB');
      e.target.value = '';
      return;
    }
    if (!file.type.startsWith('video/')) {
      showVideoError('Please upload a valid video file (MP4, MOV, AVI, etc.)');
      e.target.value = '';
      return;
    }

    setVideoError('');
    setFormData((prev) => ({ ...prev, video: file }));
    e.target.value = '';
  };

  const handleRemoveVideo = () => {
    setFormData((prev) => ({ ...prev, video: null }));
    setVideoError('');
  };

  // ── Personal car: one button for photos and a video ───────────
  const handlePersonalMediaChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    const errors: string[] = [];
    const images: MediaFile[] = [];
    let video: File | null = null;
    let slots = MAX_IMAGES - formData.exteriorImages.length - existingImages.filter((r) => r.image_type === 'Exterior').length;

    for (const file of files) {
      if (file.type.startsWith('video/')) {
        if (file.size > MAX_VIDEO_SIZE) errors.push(`${file.name} must be under 100MB`);
        else if (!video) video = file;
        continue;
      }
      if (!file.type.startsWith('image/')) {
        errors.push(`${file.name} is not a supported photo or video`);
        continue;
      }
      if (file.size > MAX_FILE_SIZE) {
        errors.push(`${file.name} exceeds 5MB limit`);
        continue;
      }
      if (slots <= 0) {
        errors.push(`You can add up to ${MAX_IMAGES} photos — ${file.name} was skipped`);
        continue;
      }
      images.push({ file, type: 'image', image_type: 'Exterior' });
      slots--;
    }

    if (images.length > 0 || video) {
      setFormData((prev) => ({
        ...prev,
        exteriorImages: [...prev.exteriorImages, ...images],
        video: video ?? prev.video,
      }));
    }
    setMediaErrors(errors);
    e.target.value = '';
  };

  // ── ETA Handler ───────────────────────────────────────────────
  const handleETAChange = (eta: string) => {
    setFormData((prev) => ({ ...prev, eta }));
  };

  // ── Additional Info Handler ───────────────────────────────────
  const handleAdditionalInfoChange = (field: keyof AdditionalInfo, value: string) => {
    setFormData((prev) => ({
      ...prev,
      additionalInfo: { ...prev.additionalInfo, [field]: value },
    }));
  };

  // ── Features Handlers ─────────────────────────────────────────
  const handleFeatureToggle = (feature: string) => {
    setFormData((prev) => ({
      ...prev,
      features: prev.features.includes(feature)
        ? prev.features.filter((f) => f !== feature)
        : [...prev.features, feature],
    }));
  };

  // ── Contact Info Handler ──────────────────────────────────────
  const handleContactInfoChange = (field: keyof ContactInfo, value: boolean) => {
    setFormData((prev) => ({
      ...prev,
      contactInfo: { ...prev.contactInfo, [field]: value },
    }));
  };

  // ── Validation ────────────────────────────────────────────────
  // Every check lives in the fieldErrors memo above — this just decides
  // what to do once we know the result: show the summary toast, and jump
  // straight to (and flash) whichever invalid field appears first in the
  // form, so a non-technical user never has to hunt for what's wrong.
  const validateForm = (): boolean => {
    setSubmitAttempted(true);

    const errors = Object.values(fieldErrors);
    if (errors.length === 0) return true;

    toast.error(errors.join(', '), { duration: 2000 });

    const firstInvalid = FIELD_ORDER.find((field) => fieldErrors[field]);
    if (firstInvalid) scrollToAndFlash(firstInvalid);

    return false;
  };

  // ── Form Submission ───────────────────────────────────────────
  // The ad is already saved when this runs, so a problem here is shown but never undoes the ad.
  const askForVerification = async (adName: string, payment: VerificationPayment) => {
    try {
      await requestVerification({ ad: adName, mode: payment.mode, files: payment.files });
      toast.success('Verification requested. Our team will check your auction report.', { duration: 2500 });
      queryClient.invalidateQueries({ queryKey: ['wallet'] });
    } catch (err) {
      toast.error(
        `Your ad was saved, but the verification request failed: ${err instanceof Error ? err.message : 'please try again from the ad'}`,
        { duration: 2500 }
      );
    }
  };

  // The "Verified Auction Sheet" box: ticked and locked when the car came from the auction service with its sheet, or when the
  // ad is already verified / waiting to be. Otherwise it is the seller's own request, which has to be paid for on save.
  const verifiedByApi = !!foundCar?.has_auction_sheet;
  const verifyLocked = verifiedByApi || adVerification.verified || adVerification.status === 'Pending';
  const needsVerificationPayment = mode === 'main' && wantsVerification && !verifyLocked;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) return;

    if (needsVerificationPayment) {
      setShowVerifyDialog(true); // asks for the fee; saving continues from the dialog
      return;
    }
    await saveAd(null);
  };

  const saveAd = async (payment: VerificationPayment | null) => {
    setIsSubmitting(true);

    try {
      // Main form: always a car at sea. Personal form: only the short form's
      // fields count (anything typed on the main form is ignored) and the car
      // is already landed, so there's no ETA.
      const basePayload =
        mode === 'personal'
          ? {
              ...INITIAL_FORM_DATA,
              carInfo: formData.carInfo,
              mileage: formData.mileage,
              price: formData.price,
              currency: formData.currency,
              exteriorColor: formData.exteriorColor,
              description: formData.description,
              exteriorImages: formData.exteriorImages,
              video: formData.video,
              vehicleStatus: landedStatus,
              personalCar: true,
              eta: '',
              contactInfo: {
                ...INITIAL_FORM_DATA.contactInfo,
                contactNumber: formData.contactInfo.contactNumber,
                agreedToTerms: formData.contactInfo.agreedToTerms,
              },
            }
          : { ...formData, vehicleStatus: isEditing ? formData.vehicleStatus : seaStatus };
      // The ad is priced in the poster's own currency (an ad being edited keeps the currency it already has).
      const pricedPayload = { ...basePayload, currency: formData.currency || viewerCurrency };
      const payload = askForPrice ? { ...pricedPayload, price: '' } : pricedPayload;

      if (isEditing && editName) {
        await updateAdWithFiles(
          editName,
          { ...payload, mediaFiles: [...payload.exteriorImages, ...payload.interiorImages] },
          existingImages
        );
        if (payment) await askForVerification(editName, payment);
        toast.success('Ad updated successfully');
        queryClient.invalidateQueries({ queryKey: ['userwise-ads'] });
        navigate(`/seller/car/${editName}`);
        return;
      }

      const result = await submitAdWithFiles({
        ...payload,
        mediaFiles: [...payload.exteriorImages, ...payload.interiorImages],
      });

      // Verified Auction Sheet: free when the car came from the auction service with its sheet, otherwise paid (see the dialog).
      if (mode === 'main' && foundCar?.has_auction_sheet) {
        try {
          await claimApiVerification(result.name, foundCar);
        } catch (err) {
          toast.error(`Your ad was saved, but it could not be verified: ${err instanceof Error ? err.message : 'please try again later'}`, { duration: 2500 });
        }
      } else if (payment) {
        await askForVerification(result.name, payment);
      }

      toast.success(`Ad created successfully! ID: ${result.name}`);
      // The seller's own lists (My Cars, the profile's personal cars) must show it.
      queryClient.invalidateQueries({ queryKey: ['userwise-ads'] });
      queryClient.invalidateQueries({ queryKey: ['seller-ads-with-offers'] });
      setFormData(INITIAL_FORM_DATA);
      setSelectedCarInfo('');
      navigate(`/seller/car/${result.name}`);
    } catch (error) {
      const errorMessage = error instanceof Error
        ? error.message
        : 'An error occurred while submitting the form';
      toast.error(errorMessage, { duration: 2000 });
    } finally {
      setIsSubmitting(false);
      setShowVerifyDialog(false);
    }
  };

  // ── Render ────────────────────────────────────────────────────
  return (
    <div className="min-h-screen px-4 py-8 bg-[#F4F4F4] sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <p className="text-[15px] font-medium text-[#212123]">
            {isEditing ? 'Edit your ad' : mode === 'personal' ? 'My Other Cars' : ''}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">

          {/* ====== FIND YOUR CAR IN THE AUCTION (its own box, above Car Information) ====== */}
          {mode === 'main' && !isEditing && (
            <div className="bg-white shadow-sm rounded-xl">
              <div className="px-6 py-6 sm:px-8">
                <div className="max-w-md mx-auto">
                  <AuctionCarLookup found={foundCar} onFound={(car) => void applyFoundCar(car)} />
                </div>
              </div>
            </div>
          )}

          {/* ====== CAR INFORMATION SECTION ====== */}
          <div className="bg-white shadow-sm rounded-xl">
            <div className="px-6 py-6 sm:px-8">
              <h1 className="text-[24px] font-bold text-gray-900">Car Information</h1>
              <p className="mt-1 text-sm text-gray-500">
                Fields marked with <span className="text-[#FC7844]">*</span> are mandatory
              </p>
            </div>

            <div className="px-6 py-8 sm:px-8">
              <div className="max-w-md mx-auto space-y-6">
                {mode === 'main' && (
                <>
                {/* Lot Number */}
                <div data-field="lotNumber">
                  <label className={labelCls}>Lot Number</label>
                  <input
                    type="text"
                    name="lotNumber"
                    value={formData.lotNumber}
                    onChange={handleInputChange}
                    placeholder="1234A55"
                    maxLength={MAX_LOT_NUMBER_LENGTH}
                    className={`${fieldCls} ${fieldErrorCls('lotNumber')}`}
                  />
                  {hasError('lotNumber') && (
                    <p className="mt-1.5 text-xs text-red-600">{fieldErrors.lotNumber}</p>
                  )}
                </div>

                {/* VIN */}
                {/* Icon now sits inline as a flex sibling of the input
                    (gap-2, shrink-0) instead of being absolutely positioned
                    outside the box. min-w-0 on the input lets it shrink
                    properly inside the flex row so nothing pushes past the
                    parent's width on small screens. */}
                <div data-field="vin">
                  <label className={labelCls}>
                    VIN
                    <span className="ml-2 text-xs font-normal text-gray-400">
                      {formData.vin.length}/{VIN_LENGTH}
                    </span>
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      name="vin"
                      value={formData.vin}
                      onChange={handleVinChange}
                      placeholder="1234A55"
                      maxLength={VIN_LENGTH}
                      className={`${fieldCls} flex-1 min-w-0 ${fieldErrorCls('vin')}`}
                    />
                    <InfoIcon tooltip="Vehicle Identification Number — a 17-character code found on your registration documents or the driver's-side door jamb." />
                  </div>
                  {hasError('vin') && (
                    <p className="mt-1.5 text-xs text-red-600">{fieldErrors.vin}</p>
                  )}
                </div>

                {/* Bill of Lading Number */}
                <div data-field="billOfLandingNumber">
                  <label className={labelCls}>Bill of Lading Number</label>
                  <input
                    type="text"
                    name="billOfLandingNumber"
                    value={formData.billOfLandingNumber}
                    onChange={handleInputChange}
                    placeholder="Enter Bill of Lading Number"
                    maxLength={MAX_BOL_NUMBER_LENGTH}
                    className={`${fieldCls} ${fieldErrorCls('billOfLandingNumber')}`}
                  />
                  {hasError('billOfLandingNumber') && (
                    <p className="mt-1.5 text-xs text-red-600">{fieldErrors.billOfLandingNumber}</p>
                  )}
                </div>

                {/* Booking Number */}
                <div data-field="bookingNumber">
                  <label className={labelCls}>Booking Number</label>
                  <input
                    type="text"
                    name="bookingNumber"
                    value={formData.bookingNumber}
                    onChange={handleInputChange}
                    placeholder="Enter Booking Number"
                    maxLength={MAX_BOOKING_NUMBER_LENGTH}
                    className={`${fieldCls} ${fieldErrorCls('bookingNumber')}`}
                  />
                  {hasError('bookingNumber') && (
                    <p className="mt-1.5 text-xs text-red-600">{fieldErrors.bookingNumber}</p>
                  )}
                </div>

                {/* Container Number */}
                <div data-field="containerNumber">
                  <label className={labelCls}>Container Number</label>
                  <input
                    type="text"
                    name="containerNumber"
                    value={formData.containerNumber}
                    onChange={handleContainerNumberChange}
                    placeholder="ABCU1234567"
                    maxLength={11}
                    className={`${fieldCls} ${fieldErrorCls('containerNumber')}`}
                  />
                  {hasError('containerNumber') && (
                    <p className="mt-1.5 text-xs text-red-600">{fieldErrors.containerNumber}</p>
                  )}
                </div>

                {/* Vessel Name */}
                <div data-field="vesselName">
                  <label className={labelCls}>Vessel Name</label>
                  <input
                    type="text"
                    name="vesselName"
                    value={formData.vesselName}
                    onChange={handleInputChange}
                    placeholder="Enter Vessel Name"
                    maxLength={MAX_VESSEL_NAME_LENGTH}
                    className={`${fieldCls} ${fieldErrorCls('vesselName')}`}
                  />
                  {hasError('vesselName') && (
                    <p className="mt-1.5 text-xs text-red-600">{fieldErrors.vesselName}</p>
                  )}
                </div>

                {/* Voyage Number */}
                <div data-field="voyageNumber">
                  <label className={labelCls}>Voyage Number</label>
                  <input
                    type="text"
                    name="voyageNumber"
                    value={formData.voyageNumber}
                    onChange={handleInputChange}
                    placeholder="Enter Voyage Number"
                    maxLength={MAX_VOYAGE_NUMBER_LENGTH}
                    className={`${fieldCls} ${fieldErrorCls('voyageNumber')}`}
                  />
                  {hasError('voyageNumber') && (
                    <p className="mt-1.5 text-xs text-red-600">{fieldErrors.voyageNumber}</p>
                  )}
                </div>

                {/* Auction Report */}
                {/* Same inline flex pattern as VIN: the upload box is
                    flex-1 min-w-0 so it shrinks to make room for the icon
                    instead of overflowing the card on narrow screens. */}
                <div data-field="auctionReport">
                  <label className={labelCls}>Auction Report</label>
                  <div className="flex items-center gap-2">
                    <label className="relative flex-1 min-w-0 cursor-pointer">
                      <input type="file" onChange={handleFileChange} className="hidden" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" />
                      <div
                        className={`flex items-center justify-between w-full px-4 py-2.5 border rounded-lg hover:border-[#FC7844] transition ${
                          fieldErrorCls('auctionReport') || 'border-[#999DA5]'
                        }`}
                      >
                        <span className="text-sm text-[#2E2E2E] truncate">
                          {formData.auctionReport ? formData.auctionReport.name : 'Upload report'}
                        </span>
                        <svg className="w-4 h-4 text-gray-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                        </svg>
                      </div>
                    </label>
                    {isValid('auctionReport') && <CheckIcon />}
                    <InfoIcon tooltip="Upload the auction report (PDF, Word, JPG or PNG) provided when the vehicle was purchased — optional." />
                  </div>
                  {hasError('auctionReport') && (
                    <p className="mt-1.5 text-xs text-red-600">{fieldErrors.auctionReport}</p>
                  )}
                </div>

                {/* Verified Auction Sheet */}
                <div data-field="verifiedAuctionSheet">
                  <label
                    className={`flex w-fit items-center gap-2 text-sm font-bold text-gray-800 ${verifyLocked ? 'cursor-default' : 'cursor-pointer'}`}
                  >
                    <input
                      type="checkbox"
                      checked={verifyLocked || wantsVerification}
                      disabled={verifyLocked}
                      onChange={(e) => setWantsVerification(e.target.checked)}
                      className="h-4 w-4 accent-[#FC7844] disabled:cursor-default"
                    />
                    Verified Auction Sheet
                  </label>
                  <p className="mt-1.5 text-xs text-gray-500">
                    {verifiedByApi || adVerification.verified
                      ? 'The auction sheet of this car is verified.'
                      : adVerification.status === 'Pending'
                        ? 'Verification is pending: our team is checking your auction report.'
                        : 'Tick this to have our team verify your auction report. A verification fee is charged when you save the ad.'}
                  </p>
                </div>

                <hr className="my-2 border-gray-100" />
                </>
                )}

                {/* Car Info */}
                {/* min-w-0 added to the button so long selected-car text
                    (year+make+model+variant) truncates instead of forcing
                    the row wider than the card on mobile, which is what
                    was pushing the checkmark / clear "✕" button out of
                    view. Now required — Year, Make, and Model must all be
                    picked in the modal before the form can be submitted. */}
                <div data-field="carInfo">
                  <label className={labelCls}>Car Info {req}</label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsModalOpen(true)}
                      className="relative flex-1 min-w-0 text-left"
                    >
                      <span
                        className={`block w-full px-4 py-2.5 pr-10 border rounded-lg truncate ${selectTextCls(selectedCarInfo)} ${
                          fieldErrorCls('carInfo') || 'border-[#999DA5]'
                        }`}
                      >
                        {selectedCarInfo || 'Select year, make, model'}
                      </span>
                      <svg className="absolute w-4 h-4 text-gray-500 -translate-y-1/2 right-3 top-1/2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 17L17 7M17 7H7m10 0v10" />
                      </svg>
                    </button>
                    {isValid('carInfo') && <CheckIcon />}
                    {selectedCarInfo && (
                      <button type="button" onClick={handleClearCarInfo} className="px-2 py-2 text-red-500 rounded-lg hover:bg-red-50 shrink-0">✕</button>
                    )}
                  </div>
                  {hasError('carInfo') && (
                    <p className="mt-1.5 text-xs text-red-600">{fieldErrors.carInfo}</p>
                  )}
                </div>

                <hr className="my-2 border-gray-100" />

                {/* Mileage */}
                <div data-field="mileage">
                  <label className={labelCls}>Mileage</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    name="mileage"
                    value={formData.mileage}
                    onChange={handleMileageChange}
                    placeholder="50000"
                    maxLength={MAX_MILEAGE_DIGITS}
                    className={`${fieldCls} ${fieldErrorCls('mileage')}`}
                  />
                  {hasError('mileage') && (
                    <p className="mt-1.5 text-xs text-red-600">{fieldErrors.mileage}</p>
                  )}
                </div>

                {/* Price */}
                <div data-field="price">
                  <label className={labelCls}>Price ({formData.currency || viewerCurrency})</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    name="price"
                    value={askForPrice ? '' : formData.price}
                    onChange={(e) => setFormData((prev) => ({ ...prev, price: cleanAmount(e.target.value) }))}
                    disabled={askForPrice}
                    placeholder="2800000"
                    className={`${fieldCls} ${fieldErrorCls('price')} disabled:cursor-not-allowed disabled:bg-gray-100 disabled:text-gray-400`}
                  />
                  {hasError('price') && (
                    <p className="mt-1.5 text-xs text-red-600">{fieldErrors.price}</p>
                  )}
                  <label className="mt-3 flex w-fit cursor-pointer items-center gap-2 text-sm font-medium text-gray-800">
                    <input
                      type="checkbox"
                      checked={askForPrice}
                      onChange={(e) => setAskForPrice(e.target.checked)}
                      className="h-4 w-4 accent-[#FC7844]"
                    />
                    Ask for Price
                  </label>
                </div>

                {/* Exterior Color */}
                <div>
                  <label className={labelCls}>Exterior Color</label>
                  <select name="exteriorColor" value={formData.exteriorColor} onChange={handleInputChange} className={`${selectCls} ${selectTextCls(formData.exteriorColor)}`}>
                    <option value="" className="text-black">Select a color</option>
                    {colours.map((colour: Colour) => (
                      <option key={colour.name} value={colour.name} className="text-black">{colour.name}</option>
                    ))}
                  </select>
                </div>

                <hr className="my-2 border-gray-100" />

                {/* Car Description */}
                <div data-field="description">
                  <label className="flex justify-between mb-2 text-sm font-bold text-gray-800">
                    <span>Car Description</span>
                    <span className="text-xs font-normal text-gray-400">
                      Remaining Characters: ({MAX_DESCRIPTION_LENGTH - formData.description.length})
                    </span>
                  </label>
                  <textarea
                    name="description"
                    value={formData.description}
                    onChange={handleInputChange}
                    placeholder="Describe your car"
                    maxLength={MAX_DESCRIPTION_LENGTH}
                    rows={5}
                    className={`${fieldCls} resize-none ${fieldErrorCls('description')}`}
                  />
                  {hasError('description') && (
                    <p className="mt-1.5 text-xs text-red-600">{fieldErrors.description}</p>
                  )}
                  <p className="mt-2 text-xs text-gray-400">You can also use template suggested by AI,</p>
                </div>
              </div>
            </div>
          </div>

          {isEditing && existingImages.length > 0 && (
            <div className="bg-white shadow-sm rounded-xl">
              <div className="px-6 py-6 sm:px-8">
                <h2 className="text-xl font-bold text-gray-900">Current photos ({existingImages.length})</h2>
                <p className="mt-1 text-sm text-gray-500">These stay on the ad unless you remove them. New photos you add below are added after them.</p>
              </div>
              <div className="grid grid-cols-3 gap-3 px-6 pb-8 sm:grid-cols-4 sm:px-8 md:grid-cols-5">
                {existingImages.map((row, index) => (
                  <div key={`${row.image}-${index}`} className="relative overflow-hidden bg-gray-100 rounded-lg group aspect-square">
                    <img
                      src={row.image.startsWith('http') ? row.image : `${import.meta.env.VITE_API_BASE_URL}${row.image}`}
                      alt={row.image_type ?? 'Car photo'}
                      className="object-cover w-full h-full"
                    />
                    <span className="absolute top-1 left-1 rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-black">{row.image_type ?? 'Photo'}</span>
                    <CardToggle active={!!row.show_on_card} onClick={() => toggleExistingCardPhoto(index)} />
                    <button
                      type="button"
                      onClick={() => setExistingImages((prev) => prev.filter((_, i) => i !== index))}
                      className="absolute flex items-center justify-center w-6 h-6 text-white transition bg-red-500 rounded-full opacity-0 top-1 right-1 group-hover:opacity-100 hover:bg-red-600"
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {mode === 'main' && (
          <>
          {/* ====== EXTERIOR IMAGES SECTION ====== */}
          <div className="bg-white shadow-sm rounded-xl">
            <div className="px-6 py-6 sm:px-8">
              <h2 className="text-xl font-bold text-gray-900">Exterior Images</h2>
            </div>

            <div className="px-6 py-8 space-y-6 sm:px-8">
              <div>
                <label className="relative cursor-pointer">
                  <input ref={exteriorInputRef} type="file" multiple onChange={(e) => handleImageUpload(e, 'Exterior')} className="hidden" accept="image/*" />
                  <div className="w-full px-6 py-8 text-center transition border-2 border-dashed border-[#999DA5] rounded-lg hover:border-[#FC7844] hover:bg-[#FFF3EE]">
                    <svg className="w-8 h-8 mx-auto mb-2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                    </svg>
                    <button
                      type="button"
                      onClick={() => exteriorInputRef.current?.click()}
                      className="inline-block px-4 py-2 text-sm font-medium text-white transition rounded bg-[#FC7844] hover:bg-[#E8632F]"
                    >
                      + Add Exterior Photos
                    </button>
                    <p className="mt-2 text-xs text-gray-500">Max up to 10 images (5 MB each)</p>
                  </div>
                </label>

                {mediaErrors.length > 0 && (
                  <div className="mt-4 space-y-2">
                    {mediaErrors.map((error, index) => (
                      <div key={index} className="flex items-start gap-2 p-3 border border-red-200 rounded-lg bg-red-50">
                        <svg className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                          <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                        </svg>
                        <span className="text-sm text-red-700">{error}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-4">
                  <div className="flex items-start gap-2 p-3 border rounded-lg border-[#FCD9C8] bg-[#FFF3EE]">
                    <svg className="w-5 h-5 text-[#FC7844] flex-shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M18 5v8a2 2 0 01-2 2h-5l-5 4v-4H4a2 2 0 01-2-2V5a2 2 0 012-2h12a2 2 0 012 2z" clipRule="evenodd" />
                    </svg>
                    <span className="text-sm text-blue">Add clear exterior photos showing all sides of the vehicle</span>
                  </div>
                </div>
              </div>

              {formData.exteriorImages.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-sm font-semibold text-gray-900">Exterior Images ({formData.exteriorImages.length})</h3>
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {formData.exteriorImages.map((mediaFile, index) => (
                      <div key={index} className="relative p-3 transition border border-[#999DA5] rounded-lg group hover:border-gray-300">
                        <div className="flex items-center justify-center mb-2 bg-gray-100 rounded aspect-square">
                          <img src={URL.createObjectURL(mediaFile.file)} alt={mediaFile.file.name} className="object-cover w-full h-full rounded" />
                        </div>
                        <p className="mb-2 text-xs text-[#2E2E2E] truncate">{mediaFile.file.name}</p>
                        <p className="mb-2 text-xs text-gray-500">{(mediaFile.file.size / 1024).toFixed(2)} KB</p>
                        <CardToggle active={!!mediaFile.show_on_card} onClick={() => toggleNewCardPhoto(index, 'Exterior')} />
                        <button
                          type="button"
                          onClick={() => removeImageFile(index, 'Exterior')}
                          className="absolute flex items-center justify-center w-6 h-6 text-white transition bg-red-500 rounded-full opacity-0 top-1 right-1 group-hover:opacity-100 hover:bg-red-600 leading-none"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ====== INTERIOR IMAGES SECTION ====== */}
          <div className="bg-white shadow-sm rounded-xl">
            <div className="px-6 py-6 sm:px-8">
              <h2 className="text-xl font-bold text-gray-900">Interior Images</h2>
            </div>

            <div className="px-6 py-8 space-y-6 sm:px-8">
              <div>
                <label className="relative cursor-pointer">
                  <input ref={interiorInputRef} type="file" multiple onChange={(e) => handleImageUpload(e, 'Interior')} className="hidden" accept="image/*" />
                  <div className="w-full px-6 py-8 text-center transition border-2 border-dashed border-[#999DA5] rounded-lg hover:border-[#FC7844] hover:bg-[#FFF3EE]">
                    <svg className="w-8 h-8 mx-auto mb-2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                    </svg>
                    <button
                      type="button"
                      onClick={() => interiorInputRef.current?.click()}
                      className="inline-block px-4 py-2 text-sm font-medium text-white transition rounded bg-[#FC7844] hover:bg-[#E8632F]"
                    >
                      + Add Interior Photos
                    </button>
                    <p className="mt-2 text-xs text-gray-500">Max up to 10 images (5 MB each)</p>
                  </div>
                </label>

                <div className="mt-4">
                  <div className="flex items-start gap-2 p-3 border rounded-lg border-[#FCD9C8] bg-[#FFF3EE]">
                    <svg className="w-5 h-5 text-[#FC7844] flex-shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                      <path fillRule="evenodd" d="M18 5v8a2 2 0 01-2 2h-5l-5 4v-4H4a2 2 0 01-2-2V5a2 2 0 012-2h12a2 2 0 012 2z" clipRule="evenodd" />
                    </svg>
                    <span className="text-sm text-blue">Add clear interior photos including dashboard, seats, and controls</span>
                  </div>
                </div>
              </div>

              {formData.interiorImages.length > 0 && (
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-sm font-semibold text-gray-900">Interior Images ({formData.interiorImages.length})</h3>
                  </div>
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {formData.interiorImages.map((mediaFile, index) => (
                      <div key={index} className="relative p-3 transition border border-[#999DA5] rounded-lg group hover:border-gray-300">
                        <div className="flex items-center justify-center mb-2 bg-gray-100 rounded aspect-square">
                          <img src={URL.createObjectURL(mediaFile.file)} alt={mediaFile.file.name} className="object-cover w-full h-full rounded" />
                        </div>
                        <p className="mb-2 text-xs text-[#2E2E2E] truncate">{mediaFile.file.name}</p>
                        <p className="mb-2 text-xs text-gray-500">{(mediaFile.file.size / 1024).toFixed(2)} KB</p>
                        <CardToggle active={!!mediaFile.show_on_card} onClick={() => toggleNewCardPhoto(index, 'Interior')} />
                        <button
                          type="button"
                          onClick={() => removeImageFile(index, 'Interior')}
                          className="absolute flex items-center justify-center w-6 h-6 text-white transition bg-red-500 rounded-full opacity-0 top-1 right-1 group-hover:opacity-100 hover:bg-red-600 leading-none"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* ====== VEHICLE VIDEO SECTION ====== */}
          <div className="bg-white shadow-sm rounded-xl">
            <div className="px-6 py-6 sm:px-8">
              <h2 className="text-xl font-bold text-gray-900">Vehicle Video</h2>
            </div>

            <div className="px-6 py-8 space-y-6 sm:px-8">
              {!formData.video ? (
                <label className="relative cursor-pointer">
                  <input ref={videoInputRef} type="file" onChange={handleVideoChange} className="hidden" accept="video/*" />
                  <div className="w-full px-6 py-8 text-center transition border-2 border-dashed border-[#999DA5] rounded-lg hover:border-[#FC7844] hover:bg-[#FFF3EE]">
                    <svg className="w-8 h-8 mx-auto mb-2 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.723v6.554a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z" />
                    </svg>
                    <button
                      type="button"
                      onClick={() => videoInputRef.current?.click()}
                      className="inline-block px-4 py-2 text-sm font-medium text-white transition rounded bg-[#FC7844] hover:bg-[#E8632F]"
                    >
                      + Add Vehicle Video
                    </button>
                    <p className="mt-2 text-xs text-gray-500">Max 100MB · MP4, MOV, AVI supported</p>
                  </div>
                </label>
              ) : (
                <div className="relative p-3 border border-[#999DA5] rounded-lg group hover:border-gray-300">
                  <video src={URL.createObjectURL(formData.video)} controls className="w-full rounded max-h-64 bg-black" />
                  <div className="flex items-center justify-between mt-2">
                    <div>
                      <p className="text-xs font-medium text-[#2E2E2E] truncate">{formData.video.name}</p>
                      <p className="text-xs text-gray-500">{(formData.video.size / (1024 * 1024)).toFixed(2)} MB</p>
                    </div>
                    <button type="button" onClick={handleRemoveVideo} className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition">
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                      </svg>
                      Remove
                    </button>
                  </div>
                </div>
              )}

              {videoError && (
                <div className="flex items-start gap-2 p-3 border border-red-200 rounded-lg bg-red-50">
                  <svg className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                    <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                  </svg>
                  <span className="text-sm text-red-700">{videoError}</span>
                </div>
              )}

              <div className="flex items-start gap-2 p-3 border rounded-lg border-[#FCD9C8] bg-[#FFF3EE]">
                <svg className="w-5 h-5 text-[#FC7844] flex-shrink-0 mt-0.5" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M18 5v8a2 2 0 01-2 2h-5l-5 4v-4H4a2 2 0 01-2-2V5a2 2 0 012-2h12a2 2 0 012 2z" clipRule="evenodd" />
                </svg>
                <span className="text-sm text-blue">Add a walkthrough video showing the car's condition inside and out</span>
              </div>
            </div>
          </div>

          {/* ====== ETA SECTION ====== */}
          <div className="bg-white shadow-sm rounded-xl">
            <div className="px-6 py-6 sm:px-8">
              <h2 className="text-xl font-bold text-gray-900">ETA</h2>
            </div>

            <div className="px-6 py-8 sm:px-8">
              <div className="max-w-md mx-auto space-y-6">
                <div data-field="vehicleStatus">
                  <label className={labelCls}>Vehicle Status</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={isEditing ? formData.vehicleStatus : seaStatus}
                      className={`${fieldCls} flex-1 cursor-not-allowed bg-gray-100 text-gray-700`}
                    />
                    {isValid('vehicleStatus') && <CheckIcon />}
                  </div>
                  {hasError('vehicleStatus') && (
                    <p className="mt-1.5 text-xs text-red-600">{fieldErrors.vehicleStatus}</p>
                  )}
                </div>

                <div data-field="eta">
                  <label className={labelCls}>ETA</label>
                  <div className="flex items-center gap-2">
                    <select
                      value={formData.eta}
                      onChange={(e) => handleETAChange(e.target.value)}
                      className={`${selectCls} ${selectTextCls(formData.eta)} flex-1 ${fieldErrorCls('eta')}`}
                    >
                      <option value="" className="text-black">Select ETA</option>
                      {etaOptions.map((item) => (
                        <option key={item.name} value={item.name} className="text-black">{item.name}</option>
                      ))}
                    </select>
                    {isValid('eta') && <CheckIcon />}
                  </div>
                  {hasError('eta') && (
                    <p className="mt-1.5 text-xs text-red-600">{fieldErrors.eta}</p>
                  )}
                </div>

                <div>
                  <label className={labelCls}>ETD</label>
                  <select value={formData.etd} onChange={(e) => setFormData(prev => ({ ...prev, etd: e.target.value }))} className={`${selectCls} ${selectTextCls(formData.etd)}`}>
                    <option value="" className="text-black">Select ETD</option>
                    {etaOptions.map((item) => (
                      <option key={item.name} value={item.name} className="text-black">{item.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>From Country</label>
                  <select value={formData.fromCountry} onChange={(e) => setFormData(prev => ({ ...prev, fromCountry: e.target.value, fromPort: '', fromCity: '' }))} className={`${selectCls} ${selectTextCls(formData.fromCountry)}`}>
                    <option value="" className="text-black">Select From Country</option>
                    {countryList.map((c) => (
                      <option key={c.name} value={c.name} className="text-black">{c.name}</option>
                    ))}
                  </select>
                </div>

                <div data-field="toCountry">
                  <div className="flex items-center justify-between mb-2">
                    <label className="block text-sm font-bold text-gray-800">To Country {req}</label>
                    {isValid('toCountry') && <CheckIcon />}
                  </div>
                  <select value={formData.toCountry} onChange={(e) => setFormData(prev => ({ ...prev, toCountry: e.target.value, toPort: '', toCity: '' }))} className={`${selectCls} ${selectTextCls(formData.toCountry)} ${fieldErrorCls('toCountry')}`}>
                    <option value="" className="text-black">Select To Country</option>
                    {countryList.map((c) => (
                      <option key={c.name} value={c.name} className="text-black">{c.name}</option>
                    ))}
                  </select>
                  {hasError('toCountry') && (
                    <p className="mt-1.5 text-xs text-red-600">{fieldErrors.toCountry}</p>
                  )}
                </div>

                <div data-field="fromCity">
                  <label className={labelCls}>From City</label>
                  <CitySelect
                    value={formData.fromCity}
                    onChange={(city) => setFormData(prev => ({ ...prev, fromCity: city }))}
                    country={formData.fromCountry}
                    disabled={!formData.fromCountry}
                    ariaLabel="From City"
                    placeholder={formData.fromCountry ? 'Select From City' : 'Select From Country first'}
                    inputClassName={`${fieldCls} disabled:cursor-not-allowed disabled:bg-gray-100`}
                  />
                </div>

                <div data-field="toCity">
                  <label className={labelCls}>To City</label>
                  <CitySelect
                    value={formData.toCity}
                    onChange={(city) => setFormData(prev => ({ ...prev, toCity: city }))}
                    country={formData.toCountry}
                    disabled={!formData.toCountry}
                    ariaLabel="To City"
                    placeholder={formData.toCountry ? 'Select To City' : 'Select To Country first'}
                    inputClassName={`${fieldCls} disabled:cursor-not-allowed disabled:bg-gray-100`}
                  />
                </div>

                <div>
                  <label className={labelCls}>Port of Loading</label>
                  <select
                    value={formData.fromPort}
                    disabled={!formData.fromCountry}
                    onChange={(e) => setFormData(prev => ({ ...prev, fromPort: e.target.value }))}
                    className={`${selectCls} ${selectTextCls(formData.fromPort)} disabled:cursor-not-allowed disabled:bg-gray-100`}
                  >
                    <option value="" className="text-black">{formData.fromCountry ? 'Select Port of Loading' : 'Select From Country first'}</option>
                    {fromPorts.map((port) => (
                      <option key={port.name} value={port.name} className="text-black">{port.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>Port of Discharge</label>
                  <select
                    value={formData.toPort}
                    disabled={!formData.toCountry}
                    onChange={(e) => setFormData(prev => ({ ...prev, toPort: e.target.value }))}
                    className={`${selectCls} ${selectTextCls(formData.toPort)} disabled:cursor-not-allowed disabled:bg-gray-100`}
                  >
                    <option value="" className="text-black">{formData.toCountry ? 'Select Port of Discharge' : 'Select To Country first'}</option>
                    {toPorts.map((port) => (
                      <option key={port.name} value={port.name} className="text-black">{port.name}</option>
                    ))}
                  </select>
                </div>

              </div>
            </div>
          </div>

          {/* ====== ADDITIONAL INFORMATION SECTION ====== */}
          <div className="bg-white shadow-sm rounded-xl">
            <div className="px-6 py-6 sm:px-8">
              <h2 className="text-xl font-bold text-gray-900">Additional Information</h2>
            </div>

            <div className="px-6 py-8 sm:px-8">
              <div className="max-w-md mx-auto space-y-6">
                <div>
                  <label className={labelCls}>Gearbox</label>
                  <select value={formData.additionalInfo.gearbox} onChange={(e) => handleAdditionalInfoChange('gearbox', e.target.value)} className={`${selectCls} ${selectTextCls(formData.additionalInfo.gearbox)}`}>
                    <option value="" className="text-black">Select Gearbox</option>
                    {gearboxes.map((item: Gearbox) => (<option key={item.name} value={item.name} className="text-black">{item.name}</option>))}
                  </select>
                </div>

                <div data-field="engineSize">
                  <label className={labelCls}>Engine Size</label>
                  <input
                    type="text"
                    value={formData.additionalInfo.engineSize}
                    onChange={(e) => handleAdditionalInfoChange('engineSize', e.target.value)}
                    placeholder="Enter engine size"
                    maxLength={MAX_ENGINE_SIZE_LENGTH}
                    className={`${fieldCls} ${fieldErrorCls('engineSize')}`}
                  />
                  {hasError('engineSize') && (
                    <p className="mt-1.5 text-xs text-red-600">{fieldErrors.engineSize}</p>
                  )}
                </div>

                <div>
                  <label className={labelCls}>Doors</label>
                  <select value={formData.additionalInfo.doors} onChange={(e) => handleAdditionalInfoChange('doors', e.target.value)} className={`${selectCls} ${selectTextCls(formData.additionalInfo.doors)}`}>
                    <option value="" className="text-black">Select Doors</option>
                    {doors.map((item: DoorOption) => (<option key={item.name} value={item.name} className="text-black">{item.name}</option>))}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>Seats</label>
                  <select value={formData.additionalInfo.seats} onChange={(e) => handleAdditionalInfoChange('seats', e.target.value)} className={`${selectCls} ${selectTextCls(formData.additionalInfo.seats)}`}>
                    <option value="" className="text-black">Select Seats</option>
                    {seats.map((item: SeatOption) => (<option key={item.name} value={item.name} className="text-black">{item.name}</option>))}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>Fuel Type</label>
                  <select value={formData.additionalInfo.fuelType} onChange={(e) => handleAdditionalInfoChange('fuelType', e.target.value)} className={`${selectCls} ${selectTextCls(formData.additionalInfo.fuelType)}`}>
                    <option value="" className="text-black">Select Fuel Type</option>
                    {fuelTypes.map((item: FuelType) => (<option key={item.name} value={item.name} className="text-black">{item.name}</option>))}
                  </select>
                </div>

                <div data-field="batteryRange">
                  <label className={labelCls}>Battery Range</label>
                  <input
                    type="text"
                    value={formData.additionalInfo.batteryRange}
                    onChange={(e) => handleAdditionalInfoChange('batteryRange', e.target.value)}
                    placeholder="e.g., Up to 50 miles"
                    maxLength={MAX_BATTERY_RANGE_LENGTH}
                    className={`${fieldCls} ${fieldErrorCls('batteryRange')}`}
                  />
                  {hasError('batteryRange') && (
                    <p className="mt-1.5 text-xs text-red-600">{fieldErrors.batteryRange}</p>
                  )}
                </div>

                <div data-field="chargingTime">
                  <label className={labelCls}>Charging Time</label>
                  <input
                    type="text"
                    value={formData.additionalInfo.chargingTime}
                    onChange={(e) => handleAdditionalInfoChange('chargingTime', e.target.value)}
                    placeholder="e.g., Home Charging"
                    maxLength={MAX_CHARGING_TIME_LENGTH}
                    className={`${fieldCls} ${fieldErrorCls('chargingTime')}`}
                  />
                  {hasError('chargingTime') && (
                    <p className="mt-1.5 text-xs text-red-600">{fieldErrors.chargingTime}</p>
                  )}
                </div>

                <div data-field="enginePower">
                  <label className={labelCls}>Engine Power</label>
                  <div className="flex items-center gap-2">
                    <select
                      value={formData.additionalInfo.enginePower}
                      onChange={(e) => handleAdditionalInfoChange('enginePower', e.target.value)}
                      className={`${selectCls} ${selectTextCls(formData.additionalInfo.enginePower)} flex-1 ${fieldErrorCls('enginePower')}`}
                    >
                      <option value="" className="text-black">Select Engine Power</option>
                      {enginePowerOptions.map((name: string) => (<option key={name} value={name} className="text-black">{name}</option>))}
                    </select>
                    {isValid('enginePower') && <CheckIcon />}
                  </div>
                  {hasError('enginePower') && (
                    <p className="mt-1.5 text-xs text-red-600">{fieldErrors.enginePower}</p>
                  )}
                </div>

                <div>
                  <label className={labelCls}>Acceleration (0-62mph)</label>
                  <select value={formData.additionalInfo.acceleration} onChange={(e) => handleAdditionalInfoChange('acceleration', e.target.value)} className={`${selectCls} ${selectTextCls(formData.additionalInfo.acceleration)}`}>
                    <option value="" className="text-black">Select Acceleration</option>
                    {accelerationRanges.map((item: AccelerationRange) => (<option key={item.name} value={item.name} className="text-black">{item.name}</option>))}
                  </select>
                </div>

                <div data-field="fuelConsumption">
                  <label className={labelCls}>Fuel Consumption</label>
                  <input
                    type="text"
                    value={formData.additionalInfo.fuelConsumption}
                    onChange={(e) => handleAdditionalInfoChange('fuelConsumption', e.target.value)}
                    placeholder="Enter fuel consumption (e.g., 15 km/l)"
                    maxLength={MAX_FUEL_CONSUMPTION_LENGTH}
                    className={`${fieldCls} ${fieldErrorCls('fuelConsumption')}`}
                  />
                  {hasError('fuelConsumption') && (
                    <p className="mt-1.5 text-xs text-red-600">{fieldErrors.fuelConsumption}</p>
                  )}
                </div>

                <div data-field="co2Emissions">
                  <label className={labelCls}>CO2 Emissions</label>
                  <input
                    type="text"
                    value={formData.additionalInfo.co2Emissions}
                    onChange={(e) => handleAdditionalInfoChange('co2Emissions', e.target.value)}
                    placeholder="Enter CO2 emissions"
                    maxLength={MAX_CO2_EMISSIONS_LENGTH}
                    className={`${fieldCls} ${fieldErrorCls('co2Emissions')}`}
                  />
                  {hasError('co2Emissions') && (
                    <p className="mt-1.5 text-xs text-red-600">{fieldErrors.co2Emissions}</p>
                  )}
                </div>

                <div data-field="taxPerYear">
                  <label className={labelCls}>Tax Per Year</label>
                  <input
                    type="text"
                    value={formData.additionalInfo.taxPerYear}
                    onChange={(e) => handleAdditionalInfoChange('taxPerYear', e.target.value)}
                    placeholder="Enter tax amount"
                    maxLength={MAX_TAX_PER_YEAR_LENGTH}
                    className={`${fieldCls} ${fieldErrorCls('taxPerYear')}`}
                  />
                  {hasError('taxPerYear') && (
                    <p className="mt-1.5 text-xs text-red-600">{fieldErrors.taxPerYear}</p>
                  )}
                </div>

                <div>
                  <label className={labelCls}>Drive Type</label>
                  <select value={formData.additionalInfo.driveType} onChange={(e) => handleAdditionalInfoChange('driveType', e.target.value)} className={`${selectCls} ${selectTextCls(formData.additionalInfo.driveType)}`}>
                    <option value="" className="text-black">Select Drive Type</option>
                    {driveTypes.map((item: DriveType) => (<option key={item.name} value={item.name} className="text-black">{item.name}</option>))}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>Body Type</label>
                  <select value={formData.additionalInfo.bodyType} onChange={(e) => handleAdditionalInfoChange('bodyType', e.target.value)} className={`${selectCls} ${selectTextCls(formData.additionalInfo.bodyType)}`}>
                    <option value="" className="text-black">Select Body Type</option>
                    {bodyTypes.map((item: BodyType) => (<option key={item.name} value={item.name} className="text-black">{item.name}</option>))}
                  </select>
                </div>

                <div>
                  <label className={labelCls}>Boot Space</label>
                  <select value={formData.additionalInfo.bootSpace} onChange={(e) => handleAdditionalInfoChange('bootSpace', e.target.value)} className={`${selectCls} ${selectTextCls(formData.additionalInfo.bootSpace)}`}>
                    <option value="" className="text-black">Select Boot Space</option>
                    {bootSpaces.map((item: BootSpace) => (<option key={item.name} value={item.name} className="text-black">{item.name}</option>))}
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* ====== FEATURES SECTION ====== */}
          <div className="bg-white shadow-sm rounded-xl">
            <div className="px-6 py-6 sm:px-8">
              <h2 className="text-xl font-bold text-gray-900">Features</h2>
            </div>

            <div className="px-6 py-8 space-y-6 sm:px-8">
              <div>
                <input
                  type="text"
                  placeholder="Search features..."
                  value={searchFeatures}
                  onChange={(e) => setSearchFeatures(e.target.value)}
                  className={fieldCls}
                />
              </div>

              <div className="grid grid-cols-1 gap-x-6 gap-y-3 md:grid-cols-2 lg:grid-cols-3">
                {filteredFeatures.map((feature) => (
                  <label key={feature} className="flex items-start gap-3 py-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formData.features.includes(feature)}
                      onChange={() => handleFeatureToggle(feature)}
                      className="w-5 h-5 mt-0.5 rounded cursor-pointer accent-[#FC7844] shrink-0"
                    />
                    <span className="text-sm text-[#2E2E2E]">{feature}</span>
                  </label>
                ))}
              </div>

              {filteredFeatures.length === 0 && (
                <div className="py-8 text-center">
                  <p className="text-sm text-gray-500">No features found matching your search</p>
                </div>
              )}

              <div className="pt-4 border-t border-gray-100">
                <p className="text-sm text-gray-600">
                  Selected Features: <span className="font-semibold text-[#2E2E2E]">{formData.features.length}</span>
                </p>
                {formData.features.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-3">
                    {formData.features.map((feature) => (
                      <span key={feature} className="inline-flex items-center gap-1 px-3 py-1 text-xs font-medium text-[#9A3412] bg-[#FFF3EE] rounded-full">
                        {feature}
                        <button type="button" onClick={() => handleFeatureToggle(feature)} className="hover:text-[#FC7844]">✕</button>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          </>
          )}

          {/* ====== PERSONAL CAR: UPLOAD MEDIA ====== */}
          {mode === 'personal' && (
            <div className="bg-white shadow-sm rounded-xl">
              <div className="px-6 py-6 sm:px-8">
                <h2 className="text-xl font-bold text-gray-900">Upload Media</h2>
              </div>

              <div className="px-6 pb-8 sm:px-8">
                <input
                  ref={personalMediaInputRef}
                  type="file"
                  multiple
                  accept="image/*,video/*"
                  onChange={handlePersonalMediaChange}
                  className="hidden"
                />
                <div className="flex items-center justify-center gap-3 py-6">
                  <svg className="w-6 h-6 text-[#212123]" fill="none" stroke="currentColor" strokeWidth={1.6} viewBox="0 0 24 24">
                    <rect x="3" y="4" width="18" height="16" rx="2" />
                    <circle cx="9" cy="10" r="1.6" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M21 16l-5-5-8 8" />
                  </svg>
                  <button
                    type="button"
                    onClick={() => personalMediaInputRef.current?.click()}
                    className="flex items-center gap-2 px-5 py-2.5 text-sm font-medium text-white transition rounded-lg bg-[#F0652E] hover:bg-[#d9561f]"
                  >
                    <span className="text-lg leading-none">+</span> Add Photos/Video
                  </button>
                </div>
                <p className="text-xs text-center text-gray-500">
                  Up to {MAX_IMAGES} photos (5 MB each) and one video (100 MB)
                </p>

                {mediaErrors.length > 0 && (
                  <div className="mt-4 space-y-2">
                    {mediaErrors.map((error, index) => (
                      <p key={index} className="p-3 text-sm text-red-700 border border-red-200 rounded-lg bg-red-50">{error}</p>
                    ))}
                  </div>
                )}

                {(formData.exteriorImages.length > 0 || formData.video) && (
                  <div className="grid grid-cols-3 gap-3 mt-6 sm:grid-cols-4 md:grid-cols-5">
                    {formData.exteriorImages.map((mediaFile, index) => (
                      <div key={index} className="relative overflow-hidden bg-gray-100 rounded-lg group aspect-square">
                        <img src={URL.createObjectURL(mediaFile.file)} alt={mediaFile.file.name} className="object-cover w-full h-full" />
                        <CardToggle active={!!mediaFile.show_on_card} onClick={() => toggleNewCardPhoto(index, 'Exterior')} />
                        <button
                          type="button"
                          onClick={() => removeImageFile(index, 'Exterior')}
                          className="absolute flex items-center justify-center w-6 h-6 text-white transition bg-red-500 rounded-full opacity-0 top-1 right-1 group-hover:opacity-100 hover:bg-red-600"
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                    {formData.video && (
                      <div className="relative flex flex-col items-center justify-center p-2 text-center bg-gray-100 rounded-lg aspect-square">
                        <span className="text-xs font-medium text-[#212123]">Video</span>
                        <span className="w-full mt-1 text-[10px] text-gray-500 truncate">{formData.video.name}</span>
                        <button
                          type="button"
                          onClick={handleRemoveVideo}
                          className="absolute flex items-center justify-center w-6 h-6 text-white bg-red-500 rounded-full top-1 right-1 hover:bg-red-600"
                        >
                          ✕
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ====== CONTACT INFORMATION SECTION ====== */}
          <div className="bg-white shadow-sm rounded-xl">
            <div className="px-6 py-6 sm:px-8">
              <h2 className="text-xl font-bold text-gray-900">Contact Information</h2>
            </div>

            <div className="px-6 py-8 sm:px-8">
              <div className="max-w-md mx-auto">
                {(
                  [
                    { field: 'contactNumber', label: 'Contact Number' },
                    { field: 'systemChat', label: 'System Chat' },
                    { field: 'whatsappContact', label: 'WhatsApp Contact' },
                    { field: 'otherInformation', label: 'Other Information' },
                  ] as { field: keyof ContactInfo; label: string }[]
                ).filter(({ field }) => mode === 'main' || field === 'contactNumber').map(({ field, label }) => (
                  <div key={field} className="flex items-center justify-between py-4 border-b border-gray-100 last:border-0">
                    <span className="text-base font-bold text-gray-900">{label}</span>
                    <button
                      type="button"
                      onClick={() => handleContactInfoChange(field, !formData.contactInfo[field])}
                      className={`relative inline-flex items-center h-8 transition-colors rounded-full w-16 ${
                        formData.contactInfo[field] ? 'bg-[#5BAE5B]' : 'bg-gray-300'
                      }`}
                    >
                      <span className={`absolute text-[11px] font-bold text-white ${formData.contactInfo[field] ? 'left-3' : 'right-3'}`}>
                        {formData.contactInfo[field] ? 'YES' : 'NO'}
                      </span>
                      <span
                        className={`inline-block w-6 h-6 transform bg-white rounded-full shadow transition-transform ${
                          formData.contactInfo[field] ? 'translate-x-[2.25rem]' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* ====== AGREE + BUTTONS ====== */}
          <div data-field="agreedToTerms">
            <div className="flex items-start gap-3 px-2">
              <input
                type="checkbox"
                id="agreedToTerms"
                checked={formData.contactInfo.agreedToTerms}
                onChange={(e) => handleContactInfoChange('agreedToTerms', e.target.checked)}
                className={`w-5 h-5 mt-0.5 rounded cursor-pointer accent-[#FC7844] ${
                  hasError('agreedToTerms')
                    ? flashField === 'agreedToTerms'
                      ? 'outline outline-4 outline-red-400 outline-offset-2'
                      : 'outline outline-2 outline-red-500 outline-offset-2'
                    : ''
                }`}
              />
              <label
                htmlFor="agreedToTerms"
                className={`text-sm font-medium cursor-pointer ${hasError('agreedToTerms') ? 'text-red-600' : 'text-[#FC7844]'}`}
              >
                Yes I have legal rights to upload
              </label>
              {isValid('agreedToTerms') && <CheckIcon />}
            </div>
            {hasError('agreedToTerms') && (
              <p className="mt-1.5 ml-8 text-xs text-red-600">{fieldErrors.agreedToTerms}</p>
            )}
          </div>

          <div className="flex justify-end gap-3 pt-2">
            {mode === 'main' && (
              <button
                type="button"
                onClick={() => setShowCancelDialog(true)}
                className="px-6 py-2.5 border border-[#999DA5] text-gray-700 font-medium rounded-lg hover:bg-gray-50 transition disabled:opacity-50"
                disabled={isSubmitting}
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-8 py-2.5 bg-[#FC7844] hover:bg-[#E8632F] text-white font-medium rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <svg className="w-4 h-4 animate-spin" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                  </svg>
                  Submitting...
                </>
              ) : (
                isEditing ? 'Update Ad' : mode === 'personal' ? 'Upload' : 'Submit and Continue'
              )}
            </button>
          </div>
        </form>
      </div>

      {/* Car Info Modal */}
      <CarInfoModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSelect={handleCarInfoSelect}
        years={years}
        makes={makes}
        models={models}
        variants={variants}
        selectedYear={formData.carInfo.year}
        selectedMake={formData.carInfo.make}
        selectedModel={formData.carInfo.model}
        onYearChange={(year) => {
          handleCarInfoChange('year', year);
          handleCarInfoChange('make', '');
          handleCarInfoChange('model', '');
          handleCarInfoChange('variant', '');
        }}
        onMakeChange={(make) => {
          handleCarInfoChange('make', make);
          handleCarInfoChange('model', '');
          handleCarInfoChange('variant', '');
        }}
        onModelChange={(model) => {
          handleCarInfoChange('model', model);
          handleCarInfoChange('variant', '');
        }}
        onVariantChange={(variant) => handleCarInfoChange('variant', variant)}
      />

      <CancelAddCarDialog
        open={showCancelDialog}
        onStay={() => setShowCancelDialog(false)}
        onDashboard={() => navigate('/seller')}
      />
      <VerifySheetDialog
        open={showVerifyDialog}
        busy={isSubmitting}
        onCancel={() => setShowVerifyDialog(false)}
        onConfirm={(payment) => void saveAd(payment)}
      />
    </div>
  );
}