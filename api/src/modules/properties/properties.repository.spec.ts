import { Property } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { PropertiesRepository } from "./properties.repository";

type MockPrisma = {
  tenant: {
    property: {
      findMany: jest.Mock;
      findFirst: jest.Mock;
      create: jest.Mock;
      updateMany: jest.Mock;
    };
  };
  user: { findUnique: jest.Mock };
};

function buildPrismaMock(): MockPrisma {
  return {
    tenant: {
      property: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        updateMany: jest.fn(),
      },
    },
    user: { findUnique: jest.fn() },
  };
}

describe("PropertiesRepository", () => {
  let prisma: MockPrisma;
  let repo: PropertiesRepository;

  beforeEach(() => {
    prisma = buildPrismaMock();
    repo = new PropertiesRepository(prisma as unknown as PrismaService);
  });

  it("findAll queries the tenant-guarded client ordered by created_at desc", async () => {
    prisma.tenant.property.findMany.mockResolvedValue([]);
    await repo.findAll({ organization_id: "org-1" });
    expect(prisma.tenant.property.findMany).toHaveBeenCalledWith({
      where: { organization_id: "org-1" },
      orderBy: { created_at: "desc" },
    });
  });

  it("findById uses findFirst (never findUnique) so the tenant extension can inject organization_id", async () => {
    prisma.tenant.property.findFirst.mockResolvedValue(null);
    await repo.findById("prop-1", { organization_id: "org-1" });
    expect(prisma.tenant.property.findFirst).toHaveBeenCalledWith({
      where: { id: "prop-1", organization_id: "org-1" },
    });
  });

  it("create delegates to the tenant-guarded client", async () => {
    const created = { id: "prop-1" } as Property;
    prisma.tenant.property.create.mockResolvedValue(created);
    const result = await repo.create({ organization_id: "org-1" } as never);
    expect(result).toBe(created);
  });

  it("updateById uses updateMany (never update) and returns null when no row matched", async () => {
    prisma.tenant.property.updateMany.mockResolvedValue({ count: 0 });
    const result = await repo.updateById("prop-1", { organization_id: "org-1" }, { name: "X" });
    expect(prisma.tenant.property.updateMany).toHaveBeenCalledWith({
      where: { id: "prop-1", organization_id: "org-1" },
      data: { name: "X" },
    });
    expect(result).toBeNull();
  });

  it("updateById re-fetches the row via findFirst when the update matched", async () => {
    prisma.tenant.property.updateMany.mockResolvedValue({ count: 1 });
    const refetched = { id: "prop-1", name: "X" } as Property;
    prisma.tenant.property.findFirst.mockResolvedValue(refetched);
    const result = await repo.updateById("prop-1", { organization_id: "org-1" }, { name: "X" });
    expect(result).toBe(refetched);
  });

  it("findUserById reads the platform (non-tenant) User client", async () => {
    prisma.user.findUnique.mockResolvedValue({ id: "user-1", organization_id: "org-1" });
    const result = await repo.findUserById("user-1");
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: "user-1" },
      select: { id: true, organization_id: true },
    });
    expect(result).toEqual({ id: "user-1", organization_id: "org-1" });
  });
});
