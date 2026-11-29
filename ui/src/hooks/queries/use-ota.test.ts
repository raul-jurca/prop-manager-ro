import { describe, expect, it } from "vitest";
import { shouldPollOta } from "@/hooks/queries/use-ota";
import type { OtaChannelGroup, OtaSyncState } from "@/types/ota.types";

const group = (...states: OtaSyncState[]): OtaChannelGroup => ({
  listingId: "l1",
  title: "Vila",
  channels: states.map((state, i) => ({
    id: `s${i}`,
    organization_id: "o1",
    listing_id: "l1",
    platform: "Booking",
    externalId: null,
    state,
    lastSyncAt: null,
    lastError: null,
    created_at: "2026-11-29T10:00:00.000Z",
    updated_at: "2026-11-29T10:00:00.000Z",
  })),
});

describe("shouldPollOta", () => {
  it("is false with no data or only settled channels", () => {
    expect(shouldPollOta(undefined)).toBe(false);
    expect(shouldPollOta([])).toBe(false);
    expect(shouldPollOta([group("SYNCED", "FAILED"), group()])).toBe(false);
  });

  it.each<OtaSyncState>(["PENDING", "SYNCING"])("is true while a channel is %s", (state) => {
    expect(shouldPollOta([group("SYNCED"), group("FAILED", state)])).toBe(true);
  });
});
