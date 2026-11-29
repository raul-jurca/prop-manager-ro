export type { Listing, ListingStatus } from "@/data/mockData";
import type { Listing, ListingStatus } from "@/data/mockData";

export type CreateListingDto = Omit<Listing, "id" | "updated_at">;
export type UpdateListingDto = Partial<CreateListingDto>;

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
  fileName: string;
  mimeType: string;
  sizeBytes: number;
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
