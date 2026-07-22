import { OrganizationsRepository } from "./organizations.repository";
import { PrismaService } from "../../prisma/prisma.service";

function createMockPrisma() {
  return {
    organization: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      upsert: jest.fn(),
    },
    user: {
      groupBy: jest.fn(),
      findMany: jest.fn(),
    },
    tenantBranding: {
      findMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };
}

type MockPrisma = ReturnType<typeof createMockPrisma>;

describe("OrganizationsRepository", () => {
  let prisma: MockPrisma;
  let repo: OrganizationsRepository;

  beforeEach(() => {
    prisma = createMockPrisma();
    repo = new OrganizationsRepository(prisma as unknown as PrismaService);
  });

  it("findAllActive excludes soft-deleted rows, newest first", async () => {
    prisma.organization.findMany.mockResolvedValue([]);
    await repo.findAllActive();
    expect(prisma.organization.findMany).toHaveBeenCalledWith({
      where: { deletedAt: null },
      orderBy: { created_at: "desc" },
    });
  });

  it("findActiveById filters by id and deletedAt", async () => {
    prisma.organization.findFirst.mockResolvedValue(null);
    await repo.findActiveById("org1");
    expect(prisma.organization.findFirst).toHaveBeenCalledWith({
      where: { id: "org1", deletedAt: null },
    });
  });

  it("countOwnersByOrg maps groupBy rows to a Map keyed by organization_id", async () => {
    prisma.user.groupBy.mockResolvedValue([
      { organization_id: "org1", _count: { _all: 3 } },
      { organization_id: "org2", _count: { _all: 0 } },
    ]);
    const result = await repo.countOwnersByOrg(["org1", "org2"]);
    expect(result.get("org1")).toBe(3);
    expect(result.get("org2")).toBe(0);
    expect(prisma.user.groupBy).toHaveBeenCalledWith({
      by: ["organization_id"],
      where: { organization_id: { in: ["org1", "org2"] }, role: "OWNER" },
      _count: { _all: true },
    });
  });

  it("findSuperUsersByOrg keeps only the earliest ORG_ADMIN per org", async () => {
    const early = { id: "u1", organization_id: "org1", created_at: new Date("2024-01-01") };
    const later = { id: "u2", organization_id: "org1", created_at: new Date("2024-02-01") };
    prisma.user.findMany.mockResolvedValue([early, later]);
    const result = await repo.findSuperUsersByOrg(["org1"]);
    expect(result.get("org1")).toBe(early);
    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: { organization_id: { in: ["org1"] }, role: "ORG_ADMIN" },
      orderBy: { created_at: "asc" },
    });
  });

  it("findBrandingsByOrg maps rows to a Map keyed by organization_id", async () => {
    const row = { organization_id: "org1", slug: "test" };
    prisma.tenantBranding.findMany.mockResolvedValue([row]);
    const result = await repo.findBrandingsByOrg(["org1"]);
    expect(result.get("org1")).toBe(row);
  });

  it("create wraps organization + branding creation in a single transaction with currentUserCount forced to 0", async () => {
    const createdOrg = { id: "org1" };
    const tx = {
      organization: { create: jest.fn().mockResolvedValue(createdOrg) },
      tenantBranding: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma.$transaction.mockImplementation((cb: (tx: unknown) => unknown) => cb(tx));

    const input = {
      name: "Test",
      cui: "RO1",
      legalForm: "SRL" as const,
      registrationNumber: "J1",
      address: "A",
      city: "C",
      county: "Cty",
      contactEmail: "a@b.ro",
      contactPhone: "+40",
      website: "",
      subdomain: "test",
      plan: "Basic" as const,
      maxUsers: 100,
      maxProperties: -1,
      maxListingsPerProperty: 50,
      status: "PENDING" as const,
      billingEmail: "b@a.ro",
      renewalDate: new Date("2026-01-01"),
      billingStatus: "UP_TO_DATE" as const,
      internalNotes: "",
      branding: {
        slug: "test",
        organizationName: "Test",
        logoUrl: null,
        logoAltText: "Test",
        loginImageUrl: "https://x",
        loginImageAlt: "alt",
        tagline: "tag",
        primaryColor: "#4F46E5",
        faviconUrl: null,
      },
    };

    const result = await repo.create(input);

    expect(tx.organization.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ name: "Test", currentUserCount: 0 }),
    });
    expect(tx.tenantBranding.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ organization_id: "org1", slug: "test" }),
    });
    expect(result).toBe(createdOrg);
  });

  it("update forwards only the given data (never currentUserCount, which the type excludes)", async () => {
    prisma.organization.update.mockResolvedValue({ id: "org1" });
    await repo.update("org1", { name: "New name" });
    expect(prisma.organization.update).toHaveBeenCalledWith({
      where: { id: "org1" },
      data: { name: "New name" },
    });
  });

  it("softDelete sets deletedAt", async () => {
    prisma.organization.update.mockResolvedValue({ id: "org1" });
    await repo.softDelete("org1");
    expect(prisma.organization.update).toHaveBeenCalledWith({
      where: { id: "org1" },
      data: { deletedAt: expect.any(Date) },
    });
  });
});
