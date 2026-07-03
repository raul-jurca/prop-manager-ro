import { USE_MOCKS } from "@/lib/use-mocks";
import { apiClient, ApiError } from "@/lib/api-client";
import { delay } from "@/lib/delay";
import { listings, properties } from "@/data/mockData";
import type {
  ChecklistItem,
  CreateListingDto,
  Listing,
  ListingStatus,
  UpdateListingDto,
} from "@/types/listing.types";

const propertyOrg = (propertyId: string) =>
  properties.find((p) => p.id === propertyId)?.organization_id;

export const listingsService = {
  async getAll(orgId?: string): Promise<Listing[]> {
    if (USE_MOCKS) {
      await delay(200);
      if (!orgId) return [...listings];
      const allowed = new Set(
        properties.filter((p) => p.organization_id === orgId).map((p) => p.id),
      );
      return listings.filter((l) => allowed.has(l.property_id));
    }
    const qs = orgId ? `?organizationId=${encodeURIComponent(orgId)}` : "";
    return apiClient.get<Listing[]>(`/listings${qs}`);
  },

  async getById(id: string): Promise<Listing> {
    if (USE_MOCKS) {
      await delay(150);
      const found = listings.find((l) => l.id === id);
      if (!found) throw new ApiError(404, "Listing not found");
      return found;
    }
    return apiClient.get<Listing>(`/listings/${id}`);
  },

  async create(data: CreateListingDto): Promise<Listing> {
    if (USE_MOCKS) {
      await delay(400);
      const created: Listing = {
        ...data,
        id: `list_${Date.now()}`,
        updated_at: new Date().toISOString().slice(0, 10),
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
        updated_at: new Date().toISOString().slice(0, 10),
      };
      return listings[idx];
    }
    return apiClient.patch<Listing>(`/listings/${id}`, data);
  },

  async transitionStatus(id: string, status: ListingStatus): Promise<Listing> {
    if (USE_MOCKS) {
      return listingsService.update(id, { status });
    }
    return apiClient.post<Listing>(`/listings/${id}/transition`, { status });
  },

  async getChecklist(id: string): Promise<ChecklistItem[]> {
    if (USE_MOCKS) {
      await delay(150);
      // Static demo checklist
      return [
        { id: "title", label: "Title set", done: true },
        { id: "photos", label: "≥ 5 photos uploaded", done: false },
        { id: "description", label: "Description written", done: true },
        { id: "pricing", label: "Pricing configured", done: false },
      ];
    }
    return apiClient.get<ChecklistItem[]>(`/listings/${id}/checklist`);
  },

  // Helper retained for inter-service convenience.
  _propertyOrg: propertyOrg,
};
