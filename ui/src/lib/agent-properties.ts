// Pure helpers for `/agent/properties`: the properties an agent works on, one row per property.
import { CHECKLIST_STATUSES, latestListingByProperty } from "@/lib/dashboard-rows";
import type { Listing, ListingStatus } from "@/types/listing.types";
import type { Property } from "@/types/property.types";

/** Row order: returned listings first, then work in progress, the rest after. */
const AGENT_STATUS_PRIORITY: Record<ListingStatus, number> = {
  RETURNED_TO_AGENT: 0,
  IN_PROGRESS: 1,
  READY_FOR_APPROVAL: 2,
  PENDING_APPROVAL: 3,
  LIVE: 4,
  APPROVED: 5,
  DRAFT: 6,
  SUSPENDED: 7,
  ARCHIVED: 8,
};

/** A status this UI does not know yet sorts last instead of breaking the sort (`NaN`). */
const priority = (status: ListingStatus) => AGENT_STATUS_PRIORITY[status] ?? 99;

export interface AgentPropertyRow {
  property: Property;
  /** The most recently updated listing of the property assigned to the agent. */
  listing: Listing;
  /** `listing.owner_name`; `null` when the API did not resolve one. */
  ownerName: string | null;
  /** `listing.updated_at`. */
  lastActivity: string;
}

/**
 * The properties with at least one listing assigned to `agentId` (the API lists the whole
 * organization to an agent), each with its most recent assigned listing, sorted by
 * `AGENT_STATUS_PRIORITY` and then the latest activity first.
 */
export function buildAgentPropertyRows(
  properties: readonly Property[],
  listings: readonly Listing[],
  agentId: string,
): AgentPropertyRow[] {
  const latest = latestListingByProperty(listings.filter((l) => l.assigned_agent_id === agentId));
  return properties
    .flatMap((property) => {
      const listing = latest.get(property.id);
      if (!listing) return [];
      return [
        {
          property,
          listing,
          ownerName: listing.owner_name?.trim() || null,
          lastActivity: listing.updated_at,
        },
      ];
    })
    .sort(
      (a, b) =>
        priority(a.listing.status) - priority(b.listing.status) ||
        b.lastActivity.localeCompare(a.lastActivity),
    );
}

/** Ids of the row listings whose checklist is still in work (`CHECKLIST_STATUSES`): fetched. */
export function checklistListingIds(rows: readonly AgentPropertyRow[]): string[] {
  return rows.filter((r) => CHECKLIST_STATUSES.has(r.listing.status)).map((r) => r.listing.id);
}
