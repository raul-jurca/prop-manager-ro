import { listings, properties } from "@/data/mockData";
import type { OtaChannel, OtaChannelGroup, OtaPlatform, OtaSyncState } from "@/types/ota.types";

/** Demo timestamp for every seeded channel's last activity (14 min before page load). */
const SEED_TIME = new Date(Date.now() - 14 * 60 * 1000).toISOString();

/** Demo error shown on seeded `FAILED` channels. */
export const MOCK_OTA_ERROR = "Channel manager rejected the update (HTTP 502).";

/**
 * The demo `/manager/ota` grid: per listing, the connected platforms and their
 * state (platforms that are off have no row, like the API).
 */
const SEED: { listingId: string; channels: Partial<Record<OtaPlatform, OtaSyncState>> }[] = [
  { listingId: "list-1", channels: { Airbnb: "SYNCED", Booking: "SYNCED", Expedia: "FAILED" } },
  { listingId: "list-2", channels: { Airbnb: "SYNCED", Booking: "FAILED", VRBO: "SYNCED" } },
  { listingId: "list-5", channels: { Booking: "SYNCED", Expedia: "SYNCED" } },
  { listingId: "list-6", channels: { Booking: "FAILED" } },
];

export function mockListingTitle(listingId: string): string {
  return listings.find((l) => l.id === listingId)?.title ?? "";
}

/** A channel row shaped like the API's `OtaSync`. */
export function buildMockOtaChannel(
  listingId: string,
  platform: OtaPlatform,
  state: OtaSyncState,
  now: string = SEED_TIME,
): OtaChannel {
  const propertyId = listings.find((l) => l.id === listingId)?.property_id;
  return {
    id: `ota-${listingId}-${platform}`,
    organization_id: properties.find((p) => p.id === propertyId)?.organization_id ?? "",
    listing_id: listingId,
    platform,
    externalId: state === "SYNCED" ? `${platform.toLowerCase()}-${listingId}` : null,
    state,
    lastSyncAt: state === "SYNCED" ? now : null,
    lastError: state === "FAILED" ? MOCK_OTA_ERROR : null,
    created_at: SEED_TIME,
    updated_at: now,
  };
}

/** A fresh copy of the seeded channel groups (the mock OTA store starts from this). */
export function buildMockOtaGroups(): OtaChannelGroup[] {
  return SEED.map(({ listingId, channels }) => ({
    listingId,
    title: mockListingTitle(listingId),
    channels: Object.entries(channels).map(([platform, state]) =>
      buildMockOtaChannel(listingId, platform as OtaPlatform, state),
    ),
  }));
}
