import { OTA_LAST_ERROR_MAX } from "./ota.constants";
import { OtaRepository } from "./ota.repository";

describe("OtaRepository", () => {
  const otaSync = {
    findMany: jest.fn(),
    findFirst: jest.fn(),
    updateMany: jest.fn(),
    create: jest.fn(),
    deleteMany: jest.fn(),
  };
  const listing = { findFirst: jest.fn() };
  const prisma = {
    tenant: { otaSync, listing },
    otaSync: { updateMany: jest.fn(), findFirst: jest.fn() },
    listing: { findFirst: jest.fn() },
  };
  const repo = new OtaRepository(prisma as never);

  beforeEach(() => jest.clearAllMocks());

  it("upsertPending creates a PENDING row with an explicit organization_id when none exists", async () => {
    otaSync.findFirst.mockResolvedValue(null);
    otaSync.create.mockResolvedValue({ id: "o1", state: "PENDING" });
    const row = await repo.upsertPending("list-1", "Booking", "org-1");
    expect(otaSync.create).toHaveBeenCalledWith({
      data: {
        organization_id: "org-1",
        listing_id: "list-1",
        platform: "Booking",
        state: "PENDING",
      },
    });
    expect(row).toEqual({ id: "o1", state: "PENDING" });
  });

  it("upsertPending resets an existing channel to PENDING", async () => {
    otaSync.findFirst.mockResolvedValue({ id: "o1", state: "FAILED", lastError: "boom" });
    otaSync.updateMany.mockResolvedValue({ count: 1 });
    const row = await repo.upsertPending("list-1", "Booking", "org-1");
    expect(otaSync.updateMany).toHaveBeenCalledWith({
      where: { id: "o1" },
      data: { state: "PENDING", lastError: null },
    });
    expect(row).toMatchObject({ id: "o1", state: "PENDING", lastError: null });
  });

  it("updateChannel writes only the given fields, filtered by organization_id", async () => {
    prisma.otaSync.updateMany.mockResolvedValue({ count: 1 });
    prisma.otaSync.findFirst.mockResolvedValue({ id: "o1", state: "SYNCED", lastError: "x" });
    const row = await repo.updateChannel("o1", "org-1", { lastError: "x" });
    expect(prisma.otaSync.updateMany).toHaveBeenCalledWith({
      where: { id: "o1", organization_id: "org-1" },
      data: { lastError: "x" },
    });
    expect(row).toEqual({ id: "o1", state: "SYNCED", lastError: "x" });
  });

  it("updateChannel cuts lastError to OTA_LAST_ERROR_MAX characters", async () => {
    prisma.otaSync.updateMany.mockResolvedValue({ count: 1 });
    prisma.otaSync.findFirst.mockResolvedValue(null);
    await repo.updateChannel("o1", "org-1", { lastError: "x".repeat(OTA_LAST_ERROR_MAX + 100) });
    expect(prisma.otaSync.updateMany).toHaveBeenCalledWith({
      where: { id: "o1", organization_id: "org-1" },
      data: { lastError: "x".repeat(OTA_LAST_ERROR_MAX) },
    });
  });

  it("setState uses the base client filtered by an explicit organization_id", async () => {
    prisma.otaSync.updateMany.mockResolvedValue({ count: 1 });
    prisma.otaSync.findFirst.mockResolvedValue({ id: "o1", state: "SYNCED" });
    const row = await repo.setState("o1", "org-1", "SYNCED", {
      lastSyncAt: new Date("2026-07-09T00:00:00Z"),
      lastError: null,
    });
    expect(prisma.otaSync.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "o1", organization_id: "org-1" } }),
    );
    expect(prisma.otaSync.findFirst).toHaveBeenCalledWith({
      where: { id: "o1", organization_id: "org-1" },
    });
    expect(row).toEqual({ id: "o1", state: "SYNCED" });
  });

  it("deleteChannel returns the deleted count", async () => {
    otaSync.deleteMany.mockResolvedValue({ count: 1 });
    expect(await repo.deleteChannel("list-1", "Booking")).toBe(1);
  });

  describe("findListingSnapshot", () => {
    it("reads on the base client with an explicit organization_id and maps the snapshot", async () => {
      prisma.listing.findFirst.mockResolvedValue({
        id: "list-1",
        organization_id: "org-1",
        title: "Vila",
        description: "  ",
        property: { name: "Vila Oana", city: "Cluj" },
        pricing: { defaultPrice: 280, currency: "EUR" },
        photos: [{ url: "https://p/1.jpg" }, { url: "https://p/2.jpg" }],
        amenities: [{ key: "AC" }, { key: "WiFi" }],
      });
      const snapshot = await repo.findListingSnapshot("list-1", "org-1");
      expect(prisma.listing.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: "list-1", organization_id: "org-1" } }),
      );
      expect(listing.findFirst).not.toHaveBeenCalled();
      expect(snapshot).toEqual({
        listingId: "list-1",
        organizationId: "org-1",
        title: "Vila",
        description: null,
        propertyName: "Vila Oana",
        city: "Cluj",
        basePrice: 280,
        currency: "EUR",
        photoUrls: ["https://p/1.jpg", "https://p/2.jpg"],
        amenities: ["AC", "WiFi"],
      });
    });

    it("defaults price / currency without pricing and returns null for a missing listing", async () => {
      prisma.listing.findFirst.mockResolvedValueOnce({
        id: "list-1",
        organization_id: "org-1",
        title: "Vila",
        description: "Nice",
        property: { name: "Vila Oana", city: "Cluj" },
        pricing: null,
        photos: [],
        amenities: [],
      });
      expect(await repo.findListingSnapshot("list-1", "org-1")).toMatchObject({
        description: "Nice",
        basePrice: null,
        currency: "RON",
      });
      prisma.listing.findFirst.mockResolvedValueOnce(null);
      expect(await repo.findListingSnapshot("nope", "org-1")).toBeNull();
    });
  });
});
