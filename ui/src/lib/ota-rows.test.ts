import { describe, expect, it } from "vitest";
import { buildOtaRows, canPush, latestSyncAt, toCellState } from "@/lib/ota-rows";
import type { Listing, ListingStatus } from "@/types/listing.types";
import type { OtaChannel, OtaChannelGroup, OtaPlatform, OtaSyncState } from "@/types/ota.types";

function channel(
  listingId: string,
  platform: OtaPlatform,
  state: OtaSyncState,
  lastSyncAt: string | null = null,
): OtaChannel {
  return {
    id: `${listingId}-${platform}`,
    organization_id: "org",
    listing_id: listingId,
    platform,
    externalId: null,
    state,
    lastSyncAt,
    lastError: state === "FAILED" ? "boom" : null,
    created_at: "2026-11-29T10:00:00.000Z",
    updated_at: "2026-11-29T10:00:00.000Z",
  };
}

function listing(id: string, status: ListingStatus): Listing {
  return {
    id,
    property_id: `prop-${id}`,
    title: `Title ${id}`,
    status,
    assigned_agent_id: "agent",
    updated_at: "2026-11-29",
    ota_platforms: [],
  };
}

describe("toCellState", () => {
  it.each<[OtaSyncState | undefined, string]>([
    [undefined, "off"],
    ["PENDING", "syncing"],
    ["SYNCING", "syncing"],
    ["SYNCED", "on"],
    ["FAILED", "error"],
  ])("%s → %s", (state, expected) => {
    expect(toCellState(state ? channel("l", "Booking", state) : undefined)).toBe(expected);
  });
});

describe("buildOtaRows", () => {
  it("keeps managed listings and listings with channels, in listings order", () => {
    const listings = [
      listing("a", "LIVE"),
      listing("b", "IN_PROGRESS"),
      listing("c", "ARCHIVED"),
      listing("d", "APPROVED"),
      listing("e", "SUSPENDED"),
    ];
    const groups: OtaChannelGroup[] = [
      { listingId: "c", title: "C", channels: [channel("c", "Booking", "FAILED")] },
      { listingId: "a", title: "A", channels: [channel("a", "Airbnb", "SYNCED")] },
    ];
    const rows = buildOtaRows(listings, groups);
    expect(rows.map((r) => r.listingId)).toEqual(["a", "c", "d", "e"]);
    expect(rows[0]).toEqual({
      listingId: "a",
      title: "Title a",
      propertyId: "prop-a",
      status: "LIVE",
      channels: { Airbnb: groups[1].channels[0] },
    });
    expect(rows[2].channels).toEqual({});
  });

  it("appends channel groups whose listing is not loaded", () => {
    const groups: OtaChannelGroup[] = [
      { listingId: "x", title: "X", channels: [channel("x", "VRBO", "PENDING")] },
      { listingId: "y", title: "Y", channels: [] },
    ];
    const rows = buildOtaRows([listing("a", "LIVE")], groups);
    expect(rows.map((r) => [r.listingId, r.title, r.propertyId, r.status])).toEqual([
      ["a", "Title a", "prop-a", "LIVE"],
      ["x", "X", null, null],
    ]);
    expect(rows[1].channels.VRBO?.state).toBe("PENDING");
  });

  it("ignores a listing with an empty channel group unless it is managed", () => {
    const groups: OtaChannelGroup[] = [{ listingId: "b", title: "B", channels: [] }];
    expect(buildOtaRows([listing("b", "DRAFT")], groups)).toEqual([]);
  });
});

describe("latestSyncAt", () => {
  it("returns the newest lastSyncAt or null", () => {
    expect(latestSyncAt([])).toBeNull();
    const groups: OtaChannelGroup[] = [
      {
        listingId: "a",
        title: "A",
        channels: [
          channel("a", "Booking", "SYNCED", "2026-11-29T10:00:00.000Z"),
          channel("a", "Airbnb", "PENDING"),
        ],
      },
      {
        listingId: "b",
        title: "B",
        channels: [channel("b", "VRBO", "SYNCED", "2026-11-29T11:30:00.000Z")],
      },
    ];
    expect(latestSyncAt(groups)).toBe("2026-11-29T11:30:00.000Z");
  });
});

describe("canPush", () => {
  it.each<[ListingStatus | null, boolean]>([
    ["LIVE", true],
    ["APPROVED", false],
    ["SUSPENDED", false],
    ["ARCHIVED", false],
    ["PENDING_APPROVAL", false],
    [null, false],
  ])("%s → %s", (status, expected) => {
    expect(canPush({ status })).toBe(expected);
  });
});
