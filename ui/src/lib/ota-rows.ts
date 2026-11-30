import { MANAGED_STATUSES } from "@/lib/listing-review";
import type { Listing, ListingStatus } from "@/types/listing.types";
import type { OtaAdapterMode, OtaChannel, OtaChannelGroup, OtaPlatform } from "@/types/ota.types";

/** What a `/manager/ota` grid cell shows. */
export type OtaCellState = "on" | "off" | "error" | "syncing";

/** Grid column order. */
export const OTA_PLATFORMS: readonly OtaPlatform[] = ["Airbnb", "Booking", "VRBO", "Expedia"];

export interface OtaRow {
  listingId: string;
  title: string;
  /** `null` when the listing is not in the listings query (only its channels are known). */
  propertyId: string | null;
  status: ListingStatus | null;
  channels: Partial<Record<OtaPlatform, OtaChannel>>;
}

/**
 * A `SYNCED` channel whose `lastError` an OTA webhook set without changing its
 * state: an imported booking that overlaps another stay is rejected and
 * flagged that way (the listing stays live on the channel).
 */
export function isBookingConflict(channel?: OtaChannel): boolean {
  return channel?.state === "SYNCED" && !!channel.lastError;
}

/**
 * No channel → off, PENDING/SYNCING → syncing, SYNCED → on (error when it
 * carries a booking conflict), FAILED → error.
 */
export function toCellState(channel?: OtaChannel): OtaCellState {
  switch (channel?.state) {
    case undefined:
      return "off";
    case "SYNCED":
      return isBookingConflict(channel) ? "error" : "on";
    case "FAILED":
      return "error";
    default:
      return "syncing";
  }
}

/** API adapter modes (`GET /ota/adapter`) that have a `manager.ota.adapterModes.*` label. */
export const OTA_ADAPTER_MODES: readonly OtaAdapterMode[] = ["sandbox", "live", "mixed"];

/**
 * One row per listing the manager distributes (`APPROVED|LIVE|SUSPENDED`) plus
 * any other listing that still has channels (so they can be disconnected), in
 * listings order; channel groups whose listing is unknown come last.
 */
export function buildOtaRows(
  listings: readonly Listing[],
  groups: readonly OtaChannelGroup[],
): OtaRow[] {
  const groupsById = new Map(groups.map((g) => [g.listingId, g]));
  const toChannels = (g?: OtaChannelGroup) =>
    Object.fromEntries((g?.channels ?? []).map((c) => [c.platform, c])) as OtaRow["channels"];

  const rows: OtaRow[] = listings
    .filter((l) => MANAGED_STATUSES.includes(l.status) || !!groupsById.get(l.id)?.channels.length)
    .map((l) => ({
      listingId: l.id,
      title: l.title,
      propertyId: l.property_id,
      status: l.status,
      channels: toChannels(groupsById.get(l.id)),
    }));

  const known = new Set(listings.map((l) => l.id));
  for (const g of groups) {
    if (known.has(g.listingId) || g.channels.length === 0) continue;
    rows.push({
      listingId: g.listingId,
      title: g.title,
      propertyId: null,
      status: null,
      channels: toChannels(g),
    });
  }
  return rows;
}

/** Newest `lastSyncAt` over every channel, or `null` when nothing has synced yet. */
export function latestSyncAt(groups: readonly OtaChannelGroup[]): string | null {
  let latest: string | null = null;
  let latestMs = -Infinity;
  for (const c of groups.flatMap((g) => g.channels)) {
    if (!c.lastSyncAt) continue;
    const ms = new Date(c.lastSyncAt).getTime();
    if (ms > latestMs) {
      latestMs = ms;
      latest = c.lastSyncAt;
    }
  }
  return latest;
}

/**
 * Only a `LIVE` listing may be pushed (connect / resync): any other row — not
 * yet published, suspended, archived or unknown — can only be disconnected.
 */
export function canPush(row: Pick<OtaRow, "status">): boolean {
  return row.status === "LIVE";
}
