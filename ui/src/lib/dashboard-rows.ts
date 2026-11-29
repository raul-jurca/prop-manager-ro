import type { ChecklistItem, Listing, ListingStatus } from "@/types/listing.types";
import type { Property } from "@/types/property.types";

// ---------------------------------------------------------------------------
// Owner dashboard
// ---------------------------------------------------------------------------

/** Per-property demo figures (mock mode only — the API reports are org-level). */
export interface OwnerDemoStats {
  occupancy: Record<string, number>;
  revenue: Record<string, number>;
}

export const DEMO_OWNER_STATS: OwnerDemoStats = {
  occupancy: { "prop-1": 86, "prop-2": 74, "prop-3": 62, "prop-4": 0 },
  revenue: { "prop-1": 6240, "prop-2": 4180, "prop-3": 2030, "prop-4": 0 },
};

/** How many property rows the owner dashboard shows (the full list is `/owner/properties`). */
export const OWNER_DASHBOARD_ROWS = 3;

export interface OwnerDashboardRow {
  id: string;
  name: string;
  city: string;
  /** Status of the property's first listing; `DRAFT` when it has none yet. */
  listingStatus: ListingStatus;
  /** Monthly occupancy %, `null` when there is no per-property figure (real mode). */
  occupancy: number | null;
  /** Monthly revenue (RON), `null` when there is no per-property figure (real mode). */
  revenue: number | null;
}

/**
 * The owner's properties with their listing status. Per-property occupancy and
 * revenue come from `demoStats` (mock mode) and are `null` without it.
 */
export function buildOwnerRows(
  properties: readonly Property[],
  listings: readonly Listing[],
  ownerId: string,
  demoStats?: OwnerDemoStats,
): OwnerDashboardRow[] {
  return properties
    .filter((p) => p.owner_id === ownerId)
    .map((p) => ({
      id: p.id,
      name: p.name,
      city: p.city,
      listingStatus: listings.find((l) => l.property_id === p.id)?.status ?? "DRAFT",
      occupancy: demoStats ? (demoStats.occupancy[p.id] ?? 0) : null,
      revenue: demoStats ? (demoStats.revenue[p.id] ?? 0) : null,
    }));
}

/** `LIVE` listings on the given properties (the "active listings" KPI). */
export function countLiveListings(
  listings: readonly Listing[],
  propertyIds: ReadonlySet<string>,
): number {
  return listings.filter((l) => l.status === "LIVE" && propertyIds.has(l.property_id)).length;
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/**
 * The current local calendar month so far, as date-only strings (`from` = the
 * 1st, `to` = today). Date-only on purpose: the API reads the first 10
 * characters, and a UTC timestamp of local midnight would land on the previous
 * day in Romania. Stable for a whole day, so it is a reusable query key.
 */
export function currentMonthRange(now: Date = new Date()): { from: string; to: string } {
  const month = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
  return { from: `${month}-01`, to: `${month}-${pad2(now.getDate())}` };
}

// ---------------------------------------------------------------------------
// Agent dashboard
// ---------------------------------------------------------------------------

/** Demo checklist % per listing (mock mode — the mock checklist only knows the title). */
export const DEMO_CHECKLIST_PROGRESS: Record<string, number> = {
  "list-1": 100,
  "list-2": 100,
  "list-3": 100,
  "list-4": 60,
  "list-5": 100,
  "list-6": 100,
};

/**
 * Statuses whose checklist is still being worked on: the dashboard fetches
 * their checklist. Every later status already passed the submit gate (100 %).
 */
export const CHECKLIST_STATUSES: ReadonlySet<ListingStatus> = new Set<ListingStatus>([
  "DRAFT",
  "IN_PROGRESS",
  "RETURNED_TO_AGENT",
]);

/**
 * Statuses an agent can send for approval from the dashboard — only once the
 * checklist is complete (`canSendForApproval`).
 */
export const SENDABLE_STATUSES: ReadonlySet<ListingStatus> = new Set<ListingStatus>([
  "IN_PROGRESS",
  "READY_FOR_APPROVAL",
]);

export interface AgentDashboardRow {
  id: string;
  propertyName: string;
  propertyCity: string;
  status: ListingStatus;
  /** 0–100; `null` while the checklist is not loaded. */
  checklistProgress: number | null;
  updatedAt: string;
}

/** Done items as a whole percentage (0 for an empty checklist). */
export function checklistPercent(items: readonly ChecklistItem[]): number {
  if (items.length === 0) return 0;
  return Math.round((items.filter((i) => i.done).length / items.length) * 100);
}

/**
 * The listings assigned to `agentId`, with the property name/city (falls back
 * to the listing title) and the checklist % (`checklistById` for statuses still
 * in work, 100 for the rest).
 */
export function buildAgentRows(
  listings: readonly Listing[],
  properties: readonly Property[],
  agentId: string,
  checklistById: Readonly<Record<string, number>>,
): AgentDashboardRow[] {
  const byId = new Map(properties.map((p) => [p.id, p]));
  return listings
    .filter((l) => l.assigned_agent_id === agentId)
    .map((l) => {
      const property = byId.get(l.property_id);
      return {
        id: l.id,
        propertyName: property?.name ?? l.title,
        propertyCity: property?.city ?? "",
        status: l.status,
        checklistProgress: CHECKLIST_STATUSES.has(l.status) ? (checklistById[l.id] ?? null) : 100,
        updatedAt: l.updated_at,
      };
    });
}

/** Same gate as the editor: a sendable status and a 100 % checklist. */
export function canSendForApproval(row: AgentDashboardRow): boolean {
  return SENDABLE_STATUSES.has(row.status) && row.checklistProgress === 100;
}

export interface AgentCounts {
  /** Not yet submitted: `DRAFT`, `IN_PROGRESS`, `READY_FOR_APPROVAL`. */
  inProgress: number;
  pending: number;
  returned: number;
}

export function countAgentRows(rows: readonly AgentDashboardRow[]): AgentCounts {
  const count = (statuses: ListingStatus[]) =>
    rows.filter((r) => statuses.includes(r.status)).length;
  return {
    inProgress: count(["DRAFT", "IN_PROGRESS", "READY_FOR_APPROVAL"]),
    pending: count(["PENDING_APPROVAL"]),
    returned: count(["RETURNED_TO_AGENT"]),
  };
}
