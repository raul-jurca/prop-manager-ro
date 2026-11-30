import type {
  ApprovalQueueItem,
  ChecklistItem,
  Listing,
  ListingStatus,
} from "@/types/listing.types";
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
  /** Status of the property's most recently updated listing; `DRAFT` when it has none yet. */
  listingStatus: ListingStatus;
  /** Monthly occupancy %, `null` when there is no per-property figure (real mode). */
  occupancy: number | null;
  /** Monthly revenue (RON), `null` when there is no per-property figure (real mode). */
  revenue: number | null;
}

/** The most recently updated listing per `property_id`. */
export function latestListingByProperty(listings: readonly Listing[]): Map<string, Listing> {
  const latest = new Map<string, Listing>();
  for (const listing of listings) {
    const current = latest.get(listing.property_id);
    if (!current || listing.updated_at > current.updated_at)
      latest.set(listing.property_id, listing);
  }
  return latest;
}

/**
 * The owner's properties with the status of each one's most recently updated listing. Per-property occupancy and
 * revenue come from `demoStats` (mock mode) and are `null` without it.
 */
export function buildOwnerRows(
  properties: readonly Property[],
  listings: readonly Listing[],
  ownerId: string,
  demoStats?: OwnerDemoStats,
): OwnerDashboardRow[] {
  const latest = latestListingByProperty(listings);
  return properties
    .filter((p) => p.owner_id === ownerId)
    .map((p) => ({
      id: p.id,
      name: p.name,
      city: p.city,
      listingStatus: latest.get(p.id)?.status ?? "DRAFT",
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
  const today = localDateKey(now);
  return { from: `${today.slice(0, 8)}01`, to: today };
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

/**
 * Checklist % of a listing: the fetched figure (`null` until loaded) while its status is still in
 * work (`CHECKLIST_STATUSES`), 100 once it passed the submit gate.
 */
export function agentChecklistProgress(
  listing: Pick<Listing, "id" | "status">,
  checklistById: Readonly<Record<string, number>>,
): number | null {
  return CHECKLIST_STATUSES.has(listing.status) ? (checklistById[listing.id] ?? null) : 100;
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
        checklistProgress: agentChecklistProgress(l, checklistById),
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

// ---------------------------------------------------------------------------
// Publishing-manager dashboard
// ---------------------------------------------------------------------------

export interface ManagerRow {
  id: string;
  title: string;
  status: ListingStatus;
  propertyId: string;
  /** Property city carried by a queue item (`""` for list items — resolve via the properties query). */
  city: string;
  agentName: string;
  ownerName: string;
  updatedAt: string;
  otaPlatforms: readonly string[];
}

export interface ManagerSections {
  /** The approval queue (`READY_FOR_APPROVAL|PENDING_APPROVAL`). */
  queue: ManagerRow[];
  /** `APPROVED` — ready to publish. */
  ready: ManagerRow[];
  live: ManagerRow[];
  /** `SUSPENDED` and `ARCHIVED`. */
  suspended: ManagerRow[];
  /** `APPROVED|LIVE` listings last changed today (local date). */
  approvedToday: number;
  /** `LIVE` listings. */
  published: number;
}

/**
 * Local calendar day (`YYYY-MM-DD`) of an `updated_at` value. A date-only value
 * is already a calendar day; a timestamp is converted to the local zone.
 */
export function localDateKey(value: string | Date): string {
  if (typeof value === "string") {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return value.slice(0, 10);
    return localDateKey(parsed);
  }
  return `${value.getFullYear()}-${pad2(value.getMonth() + 1)}-${pad2(value.getDate())}`;
}

function toManagerRow(l: Listing, agentName = l.assigned_agent_name, city = ""): ManagerRow {
  return {
    id: l.id,
    title: l.title,
    status: l.status,
    propertyId: l.property_id,
    city,
    agentName: agentName ?? "",
    ownerName: l.owner_name ?? "",
    updatedAt: l.updated_at,
    otaPlatforms: l.ota_platforms ?? [],
  };
}

/**
 * The manager dashboard lists: the queue from the approvals query (owner name
 * taken from the matching list item), the rest bucketed by status from the
 * listings query, plus the KPI counters derived from statuses and `updated_at`.
 */
export function buildManagerSections(
  listings: readonly Listing[],
  queue: readonly ApprovalQueueItem[],
  today: Date,
): ManagerSections {
  const ownerById = new Map(listings.map((l) => [l.id, l.owner_name]));
  const byStatus = (statuses: readonly ListingStatus[]) =>
    listings.filter((l) => statuses.includes(l.status)).map((l) => toManagerRow(l));
  const todayKey = localDateKey(today);
  return {
    queue: queue.map((q) =>
      toManagerRow(
        { ...q, owner_name: q.owner_name ?? ownerById.get(q.id) },
        q.agent_name,
        q.property.city,
      ),
    ),
    ready: byStatus(["APPROVED"]),
    live: byStatus(["LIVE"]),
    suspended: byStatus(["SUSPENDED", "ARCHIVED"]),
    approvedToday: listings.filter(
      (l) =>
        (l.status === "APPROVED" || l.status === "LIVE") && localDateKey(l.updated_at) === todayKey,
    ).length,
    published: listings.filter((l) => l.status === "LIVE").length,
  };
}

/** Reactivate (`SUSPENDED → APPROVED → LIVE`) is the only legal way back; `ARCHIVED` is final. */
export function canReactivate(row: Pick<ManagerRow, "status">): boolean {
  return row.status === "SUSPENDED";
}

/** Suspension reason + date per listing id (the API does not return the reason). */
export type SuspensionInfo = Readonly<Record<string, { reason: string; date: string }>>;

/** Demo suspension reason for the seeded archived listing (mock mode only). */
export const DEMO_SUSPENSION_INFO: SuspensionInfo = {
  "list-6": { reason: "Owner request — extensive renovation", date: "2025-03-01" },
};
