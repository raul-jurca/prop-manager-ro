import { USE_MOCKS } from "@/lib/use-mocks";
import { apiClient } from "@/lib/api-client";
import { delay } from "@/lib/delay";
import { listings, properties, users } from "@/data/mockData";
import { listingsService } from "@/services/listings.service";
import type { ApprovalQueueItem, Listing } from "@/types/listing.types";

/** Statuses the publishing manager's queue shows (same filter as the API). */
const QUEUE_STATUSES = new Set<Listing["status"]>(["READY_FOR_APPROVAL", "PENDING_APPROVAL"]);

function toMockQueueItem(listing: Listing): ApprovalQueueItem {
  const property = properties.find((p) => p.id === listing.property_id);
  return {
    ...listing,
    agent_name: users.find((u) => u.id === listing.assigned_agent_id)?.name ?? "",
    property: {
      id: listing.property_id,
      name: property?.name ?? "",
      city: property?.city ?? "",
      thumbnail_url: property?.thumbnail_url ?? "",
    },
  };
}

/**
 * Publishing-manager actions. Every mock action goes through
 * `listingsService.transitionStatus` — the single mock mutation path.
 */
export const approvalsService = {
  async getQueue(): Promise<ApprovalQueueItem[]> {
    if (USE_MOCKS) {
      await delay(200);
      return listings.filter((l) => QUEUE_STATUSES.has(l.status)).map(toMockQueueItem);
    }
    return apiClient.get<ApprovalQueueItem[]>("/approvals/queue");
  },

  async approve(id: string): Promise<Listing> {
    if (USE_MOCKS) return listingsService.transitionStatus(id, "APPROVED");
    return apiClient.post<Listing>(`/approvals/${id}/approve`, {});
  },

  /** `reason` must be ≥ 20 characters (enforced by the API). */
  async returnToAgent(id: string, reason: string): Promise<Listing> {
    if (USE_MOCKS) return listingsService.transitionStatus(id, "RETURNED_TO_AGENT", reason);
    return apiClient.post<Listing>(`/approvals/${id}/return`, { reason });
  },

  /** `reason` must be ≥ 10 characters (enforced by the API). */
  async suspend(id: string, reason: string): Promise<Listing> {
    if (USE_MOCKS) return listingsService.transitionStatus(id, "SUSPENDED", reason);
    return apiClient.post<Listing>(`/approvals/${id}/suspend`, { reason });
  },

  /** `APPROVED → LIVE`; the API queues the OTA push for the listing's platforms. */
  async publish(id: string): Promise<Listing> {
    if (USE_MOCKS) return listingsService.transitionStatus(id, "LIVE");
    return apiClient.post<Listing>(`/approvals/${id}/publish`, {});
  },
};
