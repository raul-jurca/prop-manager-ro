import { ListingStatus, OtaPlatform } from "@prisma/client";

export interface ListingResponse {
  id: string;
  property_id: string;
  title: string;
  status: ListingStatus;
  assigned_agent_id: string;
  updated_at: string;
  ota_platforms: OtaPlatform[];
  return_reason?: string;
}

interface ListingFlatRow {
  id: string;
  property_id: string;
  title: string;
  status: ListingStatus;
  assigned_agent_id: string;
  updated_at: Date;
  otaPlatforms: readonly OtaPlatform[];
  returnReason: string | null;
}

/** "First Last", trimmed — how the assigned agent is shown on listing screens. */
export function toPersonName(person: { firstName: string; lastName: string }): string {
  return `${person.firstName} ${person.lastName}`.trim();
}

export function toListingResponse(row: ListingFlatRow): ListingResponse {
  const response: ListingResponse = {
    id: row.id,
    property_id: row.property_id,
    title: row.title,
    status: row.status,
    assigned_agent_id: row.assigned_agent_id,
    updated_at: row.updated_at.toISOString(),
    ota_platforms: [...row.otaPlatforms],
  };
  if (row.returnReason) {
    response.return_reason = row.returnReason;
  }
  return response;
}

/** `GET /listings` item: the flat shape plus the names dashboards show. */
export type ListingListItem = ListingResponse & {
  assigned_agent_name: string;
  owner_name: string;
};

interface ListingListRow extends ListingFlatRow {
  assignedAgent: { firstName: string; lastName: string };
  property: { owner: { firstName: string; lastName: string } };
}

export function toListingListItem(row: ListingListRow): ListingListItem {
  return {
    ...toListingResponse(row),
    assigned_agent_name: toPersonName(row.assignedAgent),
    owner_name: toPersonName(row.property.owner),
  };
}

export interface ListingPhotoResponse {
  id: string;
  url: string;
  caption: string | null;
  position: number;
}

export interface ListingDocumentResponse {
  id: string;
  kind: string;
  /** Object key — what `POST /files/presign-download` takes. */
  key: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  /** ISO; when the current file was committed (`updated_at` — a replace bumps it). */
  uploadedAt: string;
}

type ListingDocumentRow = Omit<ListingDocumentResponse, "key" | "uploadedAt"> & {
  r2Key: string;
  updated_at: Date;
};

export interface ListingPricingResponse {
  minPrice: number;
  defaultPrice: number;
  cleaningFee: number;
  cityTax: number;
  weekendUplift: number;
  currency: string;
}

export interface ListingCalendarBlockResponse {
  id: string;
  startDate: string;
  endDate: string;
  reason: string | null;
}

export interface ListingDetailResponse extends ListingResponse {
  assigned_agent_name: string;
  description: string;
  houseRules: string;
  defaultAvailability: string | null;
  checkinInfo: string;
  checkinDays: string[];
  photos: ListingPhotoResponse[];
  documents: ListingDocumentResponse[];
  amenities: string[];
  pricing: ListingPricingResponse | null;
  calendarBlocks: ListingCalendarBlockResponse[];
}

interface ListingDetailRow extends ListingFlatRow {
  assignedAgent: { firstName: string; lastName: string };
  description: string;
  houseRules: string;
  defaultAvailability: string | null;
  checkinInfo: string;
  checkinDays: readonly string[];
  photos: ListingPhotoResponse[];
  documents: ListingDocumentRow[];
  amenities: { key: string }[];
  pricing: ListingPricingResponse | null;
  calendarBlocks: { id: string; startDate: Date; endDate: Date; reason: string | null }[];
}

export function toListingDetailResponse(row: ListingDetailRow): ListingDetailResponse {
  return {
    ...toListingResponse(row),
    assigned_agent_name: toPersonName(row.assignedAgent),
    description: row.description,
    houseRules: row.houseRules,
    defaultAvailability: row.defaultAvailability,
    checkinInfo: row.checkinInfo,
    checkinDays: [...row.checkinDays],
    photos: row.photos.map((p) => ({
      id: p.id,
      url: p.url,
      caption: p.caption,
      position: p.position,
    })),
    documents: row.documents.map((d) => ({
      id: d.id,
      kind: d.kind,
      key: d.r2Key,
      fileName: d.fileName,
      mimeType: d.mimeType,
      sizeBytes: d.sizeBytes,
      uploadedAt: d.updated_at.toISOString(),
    })),
    amenities: row.amenities.map((a) => a.key),
    pricing: row.pricing,
    calendarBlocks: row.calendarBlocks.map((c) => ({
      id: c.id,
      startDate: c.startDate.toISOString(),
      endDate: c.endDate.toISOString(),
      reason: c.reason,
    })),
  };
}
