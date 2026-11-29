import { Test } from "@nestjs/testing";
import { PrismaService } from "../../prisma/prisma.service";
import { BrandingRepository } from "./branding.repository";

describe("BrandingRepository", () => {
  let repository: BrandingRepository;

  const tenantFindFirst = jest.fn();
  const tenantUpdateMany = jest.fn();
  const baseFindUnique = jest.fn();

  const prismaMock = {
    tenant: {
      tenantBranding: {
        findFirst: tenantFindFirst,
        updateMany: tenantUpdateMany,
      },
    },
    tenantBranding: {
      findUnique: baseFindUnique,
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [BrandingRepository, { provide: PrismaService, useValue: prismaMock }],
    }).compile();
    repository = moduleRef.get(BrandingRepository);
  });

  it("findByOrgId queries the tenant-guarded client by organization_id", async () => {
    tenantFindFirst.mockResolvedValue({ organization_id: "org1" });
    const result = await repository.findByOrgId("org1");
    expect(tenantFindFirst).toHaveBeenCalledWith({ where: { organization_id: "org1" } });
    expect(result).toEqual({ organization_id: "org1" });
  });

  it("findBySlug queries the base (non-tenant-guarded) client", async () => {
    baseFindUnique.mockResolvedValue({ slug: "vila-oana" });
    const result = await repository.findBySlug("vila-oana");
    expect(baseFindUnique).toHaveBeenCalledWith({ where: { slug: "vila-oana" } });
    expect(result).toEqual({ slug: "vila-oana" });
  });

  it("updateByOrgId returns null and does not refetch when no row matched", async () => {
    tenantUpdateMany.mockResolvedValue({ count: 0 });
    const result = await repository.updateByOrgId("org1", { tagline: "New" });
    expect(result).toBeNull();
    expect(tenantFindFirst).not.toHaveBeenCalled();
  });

  it("updateByOrgId updates then re-fetches the row", async () => {
    tenantUpdateMany.mockResolvedValue({ count: 1 });
    tenantFindFirst.mockResolvedValue({ organization_id: "org1", tagline: "New" });
    const result = await repository.updateByOrgId("org1", { tagline: "New" });
    expect(tenantUpdateMany).toHaveBeenCalledWith({
      where: { organization_id: "org1" },
      data: { tagline: "New" },
    });
    expect(tenantFindFirst).toHaveBeenCalledWith({ where: { organization_id: "org1" } });
    expect(result).toEqual({ organization_id: "org1", tagline: "New" });
  });
});
