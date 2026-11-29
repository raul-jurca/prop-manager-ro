import { ListingsRepository } from "./listings.repository";

function mockPrisma() {
  const listingFindMany = jest.fn().mockResolvedValue([]);
  const listingFindFirst = jest.fn().mockResolvedValue(null);
  const tenantCreate = jest.fn().mockResolvedValue({ id: "list_new" });
  const baseUpdate = jest.fn().mockResolvedValue({ id: "list_1" });
  return {
    prisma: {
      tenant: {
        listing: { findMany: listingFindMany, findFirst: listingFindFirst, create: tenantCreate },
      },
      listing: { update: baseUpdate },
    },
    spies: { listingFindMany, listingFindFirst, tenantCreate, baseUpdate },
  };
}

describe("ListingsRepository", () => {
  it("findAll applies an owner filter only when ownerId is provided and includes agent/owner names", async () => {
    const { prisma, spies } = mockPrisma();
    const repo = new ListingsRepository(prisma as never);

    await repo.findAll();
    const include = {
      assignedAgent: { select: { firstName: true, lastName: true } },
      property: { select: { owner: { select: { firstName: true, lastName: true } } } },
    };
    expect(spies.listingFindMany).toHaveBeenCalledWith({
      where: {},
      orderBy: { updated_at: "desc" },
      include,
    });

    await repo.findAll("owner_1");
    expect(spies.listingFindMany).toHaveBeenLastCalledWith({
      where: { property: { owner_id: "owner_1" } },
      orderBy: { updated_at: "desc" },
      include,
    });
  });

  it("create delegates to the tenant client (org injected by extension)", async () => {
    const { prisma, spies } = mockPrisma();
    const repo = new ListingsRepository(prisma as never);
    await repo.create({
      title: "t",
      property_id: "p",
      assigned_agent_id: "a",
      otaPlatforms: [],
      status: "DRAFT",
    });
    expect(spies.tenantCreate).toHaveBeenCalledWith({
      data: {
        title: "t",
        property_id: "p",
        assigned_agent_id: "a",
        otaPlatforms: [],
        status: "DRAFT",
      },
    });
  });

  it("updateContent maps amenities/pricing/calendar to nested writes with organization_id", async () => {
    const { prisma, spies } = mockPrisma();
    const repo = new ListingsRepository(prisma as never);
    await repo.updateContent("list_1", "org_1", {
      title: "New",
      ota_platforms: ["VRBO"],
      checkinDays: ["mon"],
      amenities: ["WiFi", "AC"],
      pricing: { minPrice: 100, defaultPrice: 200, cleaningFee: 80, cityTax: 5 },
      calendarBlocks: [{ startDate: "2026-07-15", endDate: "2026-07-20", reason: "x" }],
    });
    const arg = spies.baseUpdate.mock.calls[0][0];
    expect(arg.where).toEqual({ id: "list_1" });
    expect(arg.data.title).toBe("New");
    expect(arg.data.otaPlatforms).toEqual({ set: ["VRBO"] });
    expect(arg.data.checkinDays).toEqual({ set: ["mon"] });
    expect(arg.data.amenities).toEqual({
      deleteMany: {},
      create: [
        { key: "WiFi", organization_id: "org_1" },
        { key: "AC", organization_id: "org_1" },
      ],
    });
    expect(arg.data.pricing.upsert.create).toMatchObject({
      organization_id: "org_1",
      minPrice: 100,
      defaultPrice: 200,
      cleaningFee: 80,
      cityTax: 5,
      weekendUplift: 0,
      currency: "RON",
    });
    expect(arg.data.calendarBlocks.deleteMany).toEqual({});
    expect(arg.data.calendarBlocks.create[0]).toMatchObject({
      organization_id: "org_1",
      reason: "x",
    });
  });

  it("applyTransition runs update + transition + audit in one $transaction", async () => {
    const txListingUpdate = jest.fn().mockResolvedValue({ id: "list_1", status: "APPROVED" });
    const txTransition = jest.fn().mockResolvedValue({});
    const txAudit = jest.fn().mockResolvedValue({});
    const tx = {
      listing: { update: txListingUpdate },
      listingStatusTransition: { create: txTransition },
      auditLog: { create: txAudit },
    };
    const prisma = { $transaction: jest.fn((cb: (t: unknown) => unknown) => cb(tx)) };
    const repo = new ListingsRepository(prisma as never);

    const result = await repo.applyTransition({
      id: "list_1",
      organizationId: "org_1",
      fromStatus: "PENDING_APPROVAL",
      toStatus: "APPROVED",
      actorId: "user_mgr",
      reason: undefined,
      returnReason: undefined,
      suspendReason: undefined,
      before: { status: "PENDING_APPROVAL" },
      after: { status: "APPROVED" },
    });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(txListingUpdate).toHaveBeenCalledWith({
      where: { id: "list_1" },
      data: { status: "APPROVED" },
    });
    expect(txTransition).toHaveBeenCalledWith({
      data: {
        organization_id: "org_1",
        listing_id: "list_1",
        fromStatus: "PENDING_APPROVAL",
        toStatus: "APPROVED",
        actor_id: "user_mgr",
        reason: null,
      },
    });
    expect(txAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "listing.transition",
          entity: "Listing",
          entityId: "list_1",
          organization_id: "org_1",
          actor_id: "user_mgr",
        }),
      }),
    );
    expect(result.status).toBe("APPROVED");
  });
});
