import { ApiError } from "@/lib/api-client";
import { MAX_LISTING_PHOTOS } from "@/lib/upload-rules";
import type {
  ChecklistItem,
  ListingDetail,
  ListingPhoto,
  ListingPricingInput,
  UpdateListingDto,
} from "@/types/listing.types";
import type { Property } from "@/types/property.types";

/**
 * Listing editor form model (`/listings/$id/edit`) and its mapping to and
 * from the API. Only the API-backed fields travel through
 * `toUpdateListingDto`; the rest (tagline, address, offer type, capacity,
 * deposit, pet fee, max price, stays, check-in/out hours, prep time,
 * check-out info) has no column yet and stays local to the form.
 */

export const AMENITIES = [
  "WiFi",
  "Parking",
  "Pool",
  "AC",
  "Kitchen",
  "Washing machine",
  "TV",
  "Balcony",
] as const;

export function isKnownAmenity(key: string): key is (typeof AMENITIES)[number] {
  return (AMENITIES as readonly string[]).includes(key);
}

export const WEEKDAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/** Empty photo slots shown by default — enough to reach the 10 required photos. */
export const PHOTO_SLOTS = 10;

/**
 * Empty "add photo" tiles after `count` photos (uploaded or uploading): enough to reach
 * `PHOTO_SLOTS`, then always one more, none once the listing holds `MAX_LISTING_PHOTOS`.
 */
export function emptyPhotoSlots(count: number): number {
  if (count >= MAX_LISTING_PHOTOS) return 0;
  return Math.max(PHOTO_SLOTS, count + 1) - count;
}

/** Demo mode: puts uploaded photo URLs into the first empty slots, appending past the last one. */
export function placeDemoPhotos(
  slots: readonly (string | null)[],
  urls: readonly string[],
): (string | null)[] {
  const next = [...slots];
  for (const url of urls) {
    const free = next.indexOf(null);
    if (free === -1) next.push(url);
    else next[free] = url;
  }
  return next;
}

/** The 7 checklist sections, keyed like the server checklist ids. */
export const SECTION_KEYS = [
  "general",
  "photos",
  "amenities",
  "pricing",
  "rules",
  "calendar",
  "documents",
] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

export const REQUIRED_DOCS = [
  {
    key: "contract",
    name: "Property contract",
    desc: "Ownership deed or rental contract",
    required: true,
  },
  { key: "autorizatie", name: "Hotel authorization", desc: "Operating license", required: true },
  { key: "energetic", name: "Energy certificate", desc: "Property energy class", required: true },
  { key: "buletin", name: "Owner ID card", desc: "Copy of owner's ID", required: true },
  { key: "iban", name: "Owner IBAN", desc: "Bank document for payments", required: true },
  { key: "asigurare", name: "Property insurance", desc: "Insurance policy", required: false },
  {
    key: "poze-pro",
    name: "Professional interior photos",
    desc: "Photos by professional photographer",
    required: false,
  },
] as const;

export interface BlockedPeriod {
  id: string;
  /** `YYYY-MM-DD`. */
  start: string;
  /** `YYYY-MM-DD`. */
  end: string;
  label?: string;
}

export interface UploadedDocument {
  fileName: string;
  /** ISO date or date-time of the last upload. */
  uploadedAt: string;
  /** Storage key — what `useDownloadDocument` signs. */
  key: string;
  /** Unknown for demo documents. */
  sizeBytes?: number;
}

export interface FormState {
  title: string;
  tagline: string;
  description: string;
  propertyType: string;
  offerType: string;
  street: string;
  streetNumber: string;
  city: string;
  county: string;
  postalCode: string;
  showExactAddress: boolean;
  maxGuests: number;
  bedrooms: number;
  beds: number;
  bathrooms: number;
  area: number;
  /** Demo mode only — real mode shows the listing's photos (server state, saved on upload). */
  photos: (string | null)[];
  /** Amenity key → checked. Holds the `AMENITIES` plus any other key the API returned. */
  amenities: Record<string, boolean>;
  pricing: {
    minPrice: string;
    defaultPrice: string;
    maxPrice: string;
    weekendEnabled: boolean;
    /** Absolute weekend price; the API stores the uplift over `defaultPrice` (`pricing.weekendUplift`). */
    weekendPrice: string;
    minStay: string;
    maxStay: string;
    cleaningFee: string;
    cityTax: string;
    deposit: string;
    petFeeEnabled: boolean;
    petFee: string;
    currency: string;
  };
  houseRules: string;
  calendar: {
    /** `""` = not chosen yet (the API column is nullable). */
    defaultAvailability: "available" | "blocked" | "";
    blockedPeriods: BlockedPeriod[];
    checkinFrom: string;
    checkoutUntil: string;
    checkinDays: Record<Weekday, boolean>;
    prepTime: "0" | "1" | "2";
    checkinInfo: string;
    checkoutInfo: string;
  };
  /**
   * UI document key (`REQUIRED_DOCS[].key`) → uploaded file. Demo mode only — real mode reads
   * `documentsFromDetail(listing)` (server state, saved on upload).
   */
  documents: Record<string, UploadedDocument | null>;
}

type PropertySeed = Partial<
  Pick<
    Property,
    | "city"
    | "county"
    | "address"
    | "property_type"
    | "rooms"
    | "bathrooms"
    | "max_guests"
    | "floor_area"
  >
>;

/** The form with no listing content yet, prefilled from the property. */
function emptyFormState(title: string, property?: PropertySeed): FormState {
  return {
    title,
    tagline: "",
    description: "",
    propertyType: property?.property_type ?? "",
    offerType: "Entire property",
    street: property?.address ?? "",
    streetNumber: "",
    city: property?.city ?? "",
    county: property?.county ?? "",
    postalCode: "",
    showExactAddress: false,
    maxGuests: property?.max_guests ?? 2,
    bedrooms: property?.rooms ?? 1,
    beds: property?.rooms ?? 1,
    bathrooms: property?.bathrooms ?? 1,
    area: property?.floor_area ?? 50,
    photos: Array<string | null>(PHOTO_SLOTS).fill(null),
    amenities: Object.fromEntries(AMENITIES.map((a) => [a, false])),
    pricing: {
      minPrice: "",
      defaultPrice: "",
      maxPrice: "",
      weekendEnabled: false,
      weekendPrice: "",
      minStay: "1",
      maxStay: "30",
      cleaningFee: "",
      cityTax: "",
      deposit: "",
      petFeeEnabled: false,
      petFee: "",
      currency: "RON",
    },
    houseRules: "",
    calendar: {
      defaultAvailability: "",
      blockedPeriods: [],
      checkinFrom: "15:00",
      checkoutUntil: "11:00",
      checkinDays: Object.fromEntries(WEEKDAYS.map((d) => [d, true])) as Record<Weekday, boolean>,
      prepTime: "0",
      checkinInfo: "",
      checkoutInfo: "",
    },
    documents: Object.fromEntries(REQUIRED_DOCS.map((d) => [d.key, null])),
  };
}

/** Demo (mock mode) form: the editor's historical seed with sample periods and documents. */
export function demoFormState(title: string, property?: PropertySeed): FormState {
  const base = emptyFormState(title, property);
  return {
    ...base,
    calendar: {
      ...base.calendar,
      defaultAvailability: "blocked",
      blockedPeriods: [
        { id: "bp-1", start: "2025-07-15", end: "2025-07-20", label: "Blocked" },
        { id: "bp-2", start: "2025-08-01", end: "2025-08-05", label: "Maintenance" },
      ],
    },
    documents: {
      ...base.documents,
      // Never uploaded in this tab: a download opens the demo sample PDF.
      contract: {
        fileName: "Contract-proprietate.pdf",
        uploadedAt: "2025-04-12",
        key: "mock/document/demo/contract",
      },
      autorizatie: {
        fileName: "Autorizatie-turism.pdf",
        uploadedAt: "2025-04-14",
        key: "mock/document/demo/autorizatie",
      },
      energetic: {
        fileName: "Certificat-energetic.pdf",
        uploadedAt: "2025-04-15",
        key: "mock/document/demo/energetic",
      },
    },
  };
}

/** API `DocumentKind` → UI document key (`poze_pro` → `poze-pro`). */
export function documentKeyFromKind(kind: string): string {
  return kind.replace(/_/g, "-");
}

function isWeekday(value: string): value is Weekday {
  return (WEEKDAYS as readonly string[]).includes(value);
}

/** The listing's photos in display order (by `position`). */
export function photosFromDetail(detail: ListingDetail): ListingPhoto[] {
  return [...detail.photos].sort((a, b) => a.position - b.position);
}

/** How many of the required documents are uploaded. */
export function requiredDocsProgress(documents: FormState["documents"]): {
  uploaded: number;
  total: number;
} {
  const required = REQUIRED_DOCS.filter((d) => d.required);
  return { uploaded: required.filter((d) => documents[d.key]).length, total: required.length };
}

/** The listing's documents by UI document key (`null` = not uploaded); unknown kinds are ignored. */
export function documentsFromDetail(detail: ListingDetail): FormState["documents"] {
  const documents: FormState["documents"] = Object.fromEntries(
    REQUIRED_DOCS.map((d) => [d.key, null]),
  );
  for (const doc of detail.documents) {
    const key = documentKeyFromKind(doc.kind);
    if (key in documents) {
      documents[key] = {
        fileName: doc.fileName,
        uploadedAt: doc.uploadedAt,
        key: doc.key,
        sizeBytes: doc.sizeBytes,
      };
    }
  }
  return documents;
}

/** Real mode: the form state for a listing loaded from `GET /listings/:id`. */
export function formStateFromDetail(detail: ListingDetail, property?: PropertySeed): FormState {
  const base = emptyFormState(detail.title, property);

  const photoUrls = photosFromDetail(detail).map((p) => p.url);
  const photos: (string | null)[] = [...photoUrls];
  while (photos.length < PHOTO_SLOTS) photos.push(null);

  const amenities = { ...base.amenities };
  for (const key of detail.amenities) amenities[key] = true;

  const pricing = detail.pricing
    ? {
        ...base.pricing,
        minPrice: String(detail.pricing.minPrice),
        defaultPrice: String(detail.pricing.defaultPrice),
        cleaningFee: String(detail.pricing.cleaningFee),
        cityTax: String(detail.pricing.cityTax),
        weekendEnabled: detail.pricing.weekendUplift > 0,
        weekendPrice:
          detail.pricing.weekendUplift > 0
            ? String(detail.pricing.defaultPrice + detail.pricing.weekendUplift)
            : "",
        currency: detail.pricing.currency,
      }
    : base.pricing;

  const availability = detail.defaultAvailability;
  const checkinDays = new Set(detail.checkinDays.filter(isWeekday));

  return {
    ...base,
    description: detail.description,
    photos,
    amenities,
    pricing,
    houseRules: detail.houseRules,
    calendar: {
      ...base.calendar,
      defaultAvailability:
        availability === "available" || availability === "blocked" ? availability : "",
      blockedPeriods: detail.calendarBlocks.map((b) => ({
        id: b.id,
        start: b.startDate.slice(0, 10),
        end: b.endDate.slice(0, 10),
        ...(b.reason ? { label: b.reason } : {}),
      })),
      checkinDays: Object.fromEntries(WEEKDAYS.map((d) => [d, checkinDays.has(d)])) as Record<
        Weekday,
        boolean
      >,
      checkinInfo: detail.checkinInfo,
    },
    documents: documentsFromDetail(detail),
  };
}

/** A whole, non-negative RON amount (the API stores integers), or `null` when empty or invalid. */
function parseAmount(value: string): number | null {
  if (value.trim() === "") return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : null;
}

const REQUIRED_PRICES = ["minPrice", "defaultPrice", "cleaningFee", "cityTax"] as const;

/** The pricing body, or `undefined` while a required price is empty or invalid. */
function toPricingInput(p: FormState["pricing"]): ListingPricingInput | undefined {
  const [minPrice, defaultPrice, cleaningFee, cityTax] = REQUIRED_PRICES.map((k) =>
    parseAmount(p[k]),
  );
  if (minPrice === null || defaultPrice === null || cleaningFee === null || cityTax === null) {
    return undefined;
  }
  const weekendPrice = p.weekendEnabled ? parseAmount(p.weekendPrice) : null;
  return {
    minPrice,
    defaultPrice,
    cleaningFee,
    cityTax,
    weekendUplift: weekendPrice === null ? 0 : Math.max(0, weekendPrice - defaultPrice),
    currency: p.currency,
  };
}

/**
 * Fields the agent filled in that `toUpdateListingDto` cannot send (the API
 * keeps its previous value): a blank title, or pricing that is started but
 * incomplete or not whole non-negative amounts.
 */
export function unsavableFields(state: FormState): ("title" | "pricing")[] {
  const fields: ("title" | "pricing")[] = [];
  if (!state.title.trim()) fields.push("title");
  const pricingStarted = REQUIRED_PRICES.some((k) => state.pricing[k].trim() !== "");
  if (pricingStarted && !toPricingInput(state.pricing)) fields.push("pricing");
  return fields;
}

/**
 * `PATCH /listings/:id` body: the API-backed fields only. An empty title, an
 * unchosen default availability and an incomplete set of required prices are
 * left out (the API keeps what it has) rather than sent invalid — see
 * `unsavableFields` to tell the agent. Calendar blocks are inclusive calendar
 * days: `startDate` / `endDate` are midnight UTC of the first / last blocked day.
 */
export function toUpdateListingDto(state: FormState): UpdateListingDto {
  const dto: UpdateListingDto = {
    description: state.description,
    houseRules: state.houseRules,
    checkinInfo: state.calendar.checkinInfo,
    checkinDays: WEEKDAYS.filter((d) => state.calendar.checkinDays[d]),
    amenities: Object.keys(state.amenities).filter((key) => state.amenities[key]),
    calendarBlocks: state.calendar.blockedPeriods.map((p) => ({
      startDate: `${p.start}T00:00:00.000Z`,
      endDate: `${p.end}T00:00:00.000Z`,
      ...(p.label ? { reason: p.label } : {}),
    })),
  };
  const title = state.title.trim();
  if (title) dto.title = title;
  if (state.calendar.defaultAvailability) {
    dto.defaultAvailability = state.calendar.defaultAvailability;
  }
  const pricing = toPricingInput(state.pricing);
  if (pricing) dto.pricing = pricing;
  return dto;
}

/** Server checklist → done flag per section (a section missing from the response is not done). */
export function checklistToSections(items: readonly ChecklistItem[]): Record<SectionKey, boolean> {
  const done = new Set(items.filter((i) => i.done).map((i) => i.id));
  return Object.fromEntries(SECTION_KEYS.map((key) => [key, done.has(key)])) as Record<
    SectionKey,
    boolean
  >;
}

/**
 * The failing checklist items of a 422 `CHECKLIST_INCOMPLETE` submit error
 * (`body.items`), or `null` for any other error.
 */
export function checklistFailures(error: unknown): { id: string; label: string }[] | null {
  if (!(error instanceof ApiError) || error.code !== "CHECKLIST_INCOMPLETE") return null;
  const items: unknown =
    typeof error.body === "object" && error.body !== null && "items" in error.body
      ? error.body.items
      : undefined;
  if (!Array.isArray(items)) return [];
  return items.flatMap((item: unknown) =>
    typeof item === "object" &&
    item !== null &&
    "id" in item &&
    typeof item.id === "string" &&
    "label" in item &&
    typeof item.label === "string"
      ? [{ id: item.id, label: item.label }]
      : [],
  );
}

export function isSectionKey(value: string): value is SectionKey {
  return (SECTION_KEYS as readonly string[]).includes(value);
}
