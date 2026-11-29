export type { ListingStatus } from "@/data/mockData";
import type { Listing as ListingRow, ListingStatus } from "@/data/mockData";

/**
 * A listing row. `GET /listings` items also carry the assigned agent's and the
 * property owner's display names (the mock service enriches them from mock users).
 */
export interface Listing extends ListingRow {
  assigned_agent_name?: string;
  owner_name?: string;
}

export type CreateListingDto = Omit<Listing, "id" | "updated_at">;

/** Pricing body of `PATCH /listings/:id` — whole RON amounts. */
export interface ListingPricingInput {
  minPrice: number;
  defaultPrice: number;
  cleaningFee: number;
  cityTax: number;
  weekendUplift?: number;
  currency?: string;
}

/** Calendar block body of `PATCH /listings/:id` (ISO date-times). */
export interface ListingCalendarBlockInput {
  startDate: string;
  endDate: string;
  reason?: string;
}

/**
 * Editable listing content (`PATCH /listings/:id`). The API rejects `status`
 * there — status changes go through `transitionStatus` (the mock path reuses
 * `update` for them, hence the `Listing` fields).
 */
export interface ListingContentInput {
  description?: string;
  houseRules?: string;
  defaultAvailability?: string;
  checkinInfo?: string;
  checkinDays?: string[];
  /** Replace-set of amenity keys. */
  amenities?: string[];
  pricing?: ListingPricingInput;
  /** Replace-set of blocked periods. */
  calendarBlocks?: ListingCalendarBlockInput[];
}

export type UpdateListingDto = Partial<CreateListingDto> & ListingContentInput;

export interface ChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

/** Body of `POST /listings/:id/transition`. */
export interface TransitionListingInput {
  status: ListingStatus;
  reason?: string;
}

export interface ListingPhoto {
  id: string;
  url: string;
  caption: string | null;
  position: number;
}

export interface ListingDocument {
  id: string;
  /** API document kind, e.g. `cadastru`, `poze_pro`. */
  kind: string;
  /** Storage key (`r2Key`) — what `filesService.presignDownload` takes. */
  key: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** ISO date-time of the last upload. */
  uploadedAt: string;
}

export interface ListingPricing {
  minPrice: number;
  defaultPrice: number;
  cleaningFee: number;
  cityTax: number;
  weekendUplift: number;
  currency: string;
}

export interface ListingCalendarBlock {
  id: string;
  /** ISO date-time. */
  startDate: string;
  /** ISO date-time. */
  endDate: string;
  reason: string | null;
}

/** `GET /listings/:id` — the listing plus its editable content. */
export interface ListingDetail extends Listing {
  /** "First Last" of the assigned agent. */
  assigned_agent_name?: string;
  description: string;
  houseRules: string;
  defaultAvailability: string | null;
  checkinInfo: string;
  checkinDays: string[];
  photos: ListingPhoto[];
  documents: ListingDocument[];
  /** Amenity keys. */
  amenities: string[];
  pricing: ListingPricing | null;
  calendarBlocks: ListingCalendarBlock[];
}

/** `GET /approvals/queue` item: the listing plus what the queue displays. */
export interface ApprovalQueueItem extends Listing {
  agent_name: string;
  property: {
    id: string;
    name: string;
    city: string;
    thumbnail_url: string;
  };
}
