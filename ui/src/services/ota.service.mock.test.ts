import { beforeEach, describe, expect, it, vi } from "vitest";

// Force the mock (demo) code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: true }));
// Skip the artificial demo latency.
vi.mock("@/lib/delay", () => ({ delay: () => Promise.resolve() }));

const { otaService, resetMockOta } = await import("@/services/ota.service");

const platformsOf = async (listingId: string) =>
  (await otaService.getChannels())
    .find((g) => g.listingId === listingId)
    ?.channels.map((c) => `${c.platform}:${c.state}`);

describe("otaService (mock mode)", () => {
  beforeEach(() => resetMockOta());

  it("seeds the demo grid (off platforms have no row)", async () => {
    expect(await platformsOf("list-1")).toEqual([
      "Airbnb:SYNCED",
      "Booking:SYNCED",
      "Expedia:FAILED",
    ]);
    const failed = (await otaService.getChannels())
      .flatMap((g) => g.channels)
      .filter((c) => c.state === "FAILED");
    expect(failed.every((c) => !!c.lastError)).toBe(true);
  });

  it("connect adds a SYNCED channel", async () => {
    const channel = await otaService.connect("list-1", "VRBO", {});

    expect(channel).toMatchObject({ listing_id: "list-1", platform: "VRBO", state: "SYNCED" });
    expect(await platformsOf("list-1")).toContain("VRBO:SYNCED");
  });

  it("resync turns a FAILED channel SYNCED", async () => {
    await otaService.resync("list-1", "Expedia");

    expect(await platformsOf("list-1")).toContain("Expedia:SYNCED");
  });

  it("disconnect removes the channel, and the group once empty", async () => {
    await otaService.disconnect("list-1", "Booking");
    expect(await platformsOf("list-1")).toEqual(["Airbnb:SYNCED", "Expedia:FAILED"]);

    await otaService.disconnect("list-6", "Booking");
    expect(await platformsOf("list-6")).toBeUndefined();
  });

  it("connect to an unknown listing rejects with 404", async () => {
    await expect(otaService.connect("missing", "Airbnb", {})).rejects.toMatchObject({
      status: 404,
    });
  });

  it("disconnect of a platform that is off rejects with 404", async () => {
    await expect(otaService.disconnect("list-5", "Airbnb")).rejects.toMatchObject({ status: 404 });
  });

  it("getAdapterInfo reports the sandbox without webhooks, for every platform", async () => {
    await expect(otaService.getAdapterInfo()).resolves.toEqual({
      mode: "sandbox",
      webhooksEnabled: false,
      platforms: ["Airbnb", "Booking", "VRBO", "Expedia"],
    });
  });
});
