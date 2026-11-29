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
    otaSync: { updateMany: jest.fn(), findUnique: jest.fn() },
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

  it("setState uses the base client filtered by an explicit organization_id", async () => {
    prisma.otaSync.updateMany.mockResolvedValue({ count: 1 });
    prisma.otaSync.findUnique.mockResolvedValue({ id: "o1", state: "SYNCED" });
    const row = await repo.setState("o1", "org-1", "SYNCED", {
      lastSyncAt: new Date("2026-07-09T00:00:00Z"),
      lastError: null,
    });
    expect(prisma.otaSync.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "o1", organization_id: "org-1" } }),
    );
    expect(prisma.otaSync.findUnique).toHaveBeenCalledWith({ where: { id: "o1" } });
    expect(row).toEqual({ id: "o1", state: "SYNCED" });
  });

  it("deleteChannel returns the deleted count", async () => {
    otaSync.deleteMany.mockResolvedValue({ count: 1 });
    expect(await repo.deleteChannel("list-1", "Booking")).toBe(1);
  });
});
