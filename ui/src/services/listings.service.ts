import { USE_MOCKS } from "@/lib/use-mocks";
import { apiClient, ApiError } from "@/lib/api-client";
import { delay } from "@/lib/delay";
import { localDateKey } from "@/lib/dashboard-rows";
import { listingDefaultPrices, listings, properties, users } from "@/data/mockData";
import type {
  ChecklistItem,
  CreateListingDto,
  Listing,
  ListingDetail,
  ListingPricing,
  ListingStatus,
  TransitionListingInput,
  UpdateListingDto,
} from "@/types/listing.types";

const propertyOrg = (propertyId: string) =>
  properties.find((p) => p.id === propertyId)?.organization_id;

/**
 * The agent's legal path to `PENDING_APPROVAL` from each status it can submit
 * from (mirrors the API state machine: `DRAFT|RETURNED_TO_AGENT → IN_PROGRESS →
 * READY_FOR_APPROVAL → PENDING_APPROVAL`).
 */
const SUBMIT_PATHS: Partial<Record<ListingStatus, ListingStatus[]>> = {
  DRAFT: ["IN_PROGRESS", "READY_FOR_APPROVAL", "PENDING_APPROVAL"],
  RETURNED_TO_AGENT: ["IN_PROGRESS", "READY_FOR_APPROVAL", "PENDING_APPROVAL"],
  IN_PROGRESS: ["READY_FOR_APPROVAL", "PENDING_APPROVAL"],
  READY_FOR_APPROVAL: ["PENDING_APPROVAL"],
  PENDING_APPROVAL: [],
};

/** Server checklist ids (`GET /listings/:id/checklist`), in display order. */
const CHECKLIST_IDS = [
  ["general", "General information"],
  ["photos", "Photos"],
  ["amenities", "Amenities"],
  ["pricing", "Pricing"],
  ["rules", "House rules"],
  ["calendar", "Calendar & check-in"],
  ["documents", "Documents"],
] as const;

/** Demo pricing for the listings that have a seeded base price, else `null`. */
function mockPricing(id: string): ListingPricing | null {
  const price = listingDefaultPrices[id];
  if (price === undefined) return null;
  return {
    minPrice: price,
    defaultPrice: price,
    cleaningFee: 0,
    cityTax: 0,
    weekendUplift: 0,
    currency: "RON",
  };
}

const mockUserName = (id: string | undefined) => (id && users.find((u) => u.id === id)?.name) || "";

/** Mock list item: the names `GET /listings` adds (agent + property owner). */
function withMockNames(listing: Listing): Listing {
  const ownerId = properties.find((p) => p.id === listing.property_id)?.owner_id;
  return {
    ...listing,
    assigned_agent_name: mockUserName(listing.assigned_agent_id),
    owner_name: mockUserName(ownerId),
  };
}

function findMockListing(id: string): Listing {
  const found = listings.find((l) => l.id === id);
  if (!found) throw new ApiError(404, "Listing not found");
  return found;
}

export const listingsService = {
  async getAll(orgId?: string): Promise<Listing[]> {
    if (USE_MOCKS) {
      await delay(200);
      const allowed = orgId
        ? new Set(properties.filter((p) => p.organization_id === orgId).map((p) => p.id))
        : null;
      return listings.filter((l) => !allowed || allowed.has(l.property_id)).map(withMockNames);
    }
    const qs = orgId ? `?organizationId=${encodeURIComponent(orgId)}` : "";
    return apiClient.get<Listing[]>(`/listings${qs}`);
  },

  async getById(id: string): Promise<ListingDetail> {
    if (USE_MOCKS) {
      await delay(150);
      const found = findMockListing(id);
      return {
        ...found,
        assigned_agent_name: users.find((u) => u.id === found.assigned_agent_id)?.name,
        description: "",
        houseRules: "",
        defaultAvailability: null,
        checkinInfo: "",
        checkinDays: [],
        photos: [],
        documents: [],
        amenities: [],
        pricing: mockPricing(found.id),
        calendarBlocks: [],
      };
    }
    return apiClient.get<ListingDetail>(`/listings/${id}`);
  },

  async create(data: CreateListingDto): Promise<Listing> {
    if (USE_MOCKS) {
      await delay(400);
      const created: Listing = {
        ...data,
        id: `list_${Date.now()}`,
        updated_at: localDateKey(new Date()),
      };
      listings.push(created);
      return created;
    }
    return apiClient.post<Listing>("/listings", data);
  },

  async update(id: string, data: UpdateListingDto): Promise<Listing> {
    if (USE_MOCKS) {
      await delay(300);
      const idx = listings.findIndex((l) => l.id === id);
      if (idx === -1) throw new ApiError(404, "Listing not found");
      listings[idx] = {
        ...listings[idx],
        ...data,
        updated_at: localDateKey(new Date()),
      };
      return listings[idx];
    }
    return apiClient.patch<Listing>(`/listings/${id}`, data);
  },

  async transitionStatus(id: string, status: ListingStatus, reason?: string): Promise<Listing> {
    if (USE_MOCKS) {
      // Like the API, only a return to the agent stores the reason on the listing.
      return listingsService.update(
        id,
        reason && status === "RETURNED_TO_AGENT" ? { status, return_reason: reason } : { status },
      );
    }
    const body: TransitionListingInput = reason ? { status, reason } : { status };
    return apiClient.post<Listing>(`/listings/${id}/transition`, body);
  },

  /**
   * Agent submit: walks the legal path from the current status to
   * `PENDING_APPROVAL`, skipping steps already done. A failing checklist (checked
   * before any transition, and again by the API) rejects with a 422
   * `CHECKLIST_INCOMPLETE` `ApiError` (`body.items`) and leaves the status as it was.
   */
  async submitForApproval(id: string): Promise<Listing> {
    if (USE_MOCKS) {
      return listingsService.transitionStatus(id, "PENDING_APPROVAL");
    }
    let listing = await apiClient.get<Listing>(`/listings/${id}`);
    const path = SUBMIT_PATHS[listing.status];
    if (!path) {
      throw new ApiError(409, `Listing cannot be submitted from ${listing.status}`, {
        code: "INVALID_TRANSITION",
      });
    }
    // The transitions are separate requests: check the READY_FOR_APPROVAL gate
    // up front so an incomplete listing is not left half-way (e.g. a returned
    // listing moved to IN_PROGRESS, losing its return-reason banner).
    if (path.includes("READY_FOR_APPROVAL")) {
      const failing = (await listingsService.getChecklist(id)).filter((item) => !item.done);
      if (failing.length > 0) {
        const message = "Listing checklist is incomplete.";
        const items = failing.map(({ id: itemId, label }) => ({ id: itemId, label }));
        throw new ApiError(422, message, {
          code: "CHECKLIST_INCOMPLETE",
          body: { code: "CHECKLIST_INCOMPLETE", message, items },
        });
      }
    }
    for (const status of path) {
      listing = await listingsService.transitionStatus(id, status);
    }
    return listing;
  },

  async getChecklist(id: string): Promise<ChecklistItem[]> {
    if (USE_MOCKS) {
      await delay(150);
      const hasTitle = findMockListing(id).title.trim().length > 0;
      return CHECKLIST_IDS.map(([itemId, label]) => ({
        id: itemId,
        label,
        done: itemId === "general" && hasTitle,
      }));
    }
    return apiClient.get<ChecklistItem[]>(`/listings/${id}/checklist`);
  },

  // Helper retained for inter-service convenience.
  _propertyOrg: propertyOrg,
};
