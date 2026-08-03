import { ConflictException, ForbiddenException, NotFoundException } from "@nestjs/common";
import type { TenantBranding } from "@prisma/client";
import { AccessTokenPayload } from "../auth/auth.types";
import { BrandingRepository } from "./branding.repository";
import { BrandingService } from "./branding.service";
import { DEFAULT_BRANDING } from "./branding.types";

function user(overrides: Partial<AccessTokenPayload> = {}): AccessTokenPayload {
  return {
    sub: "u1",
    email: "a@b.ro",
    role: "ORG_ADMIN",
    organization_id: "org1",
    sid: "s1",
    type: "access",
    iat: 0,
    exp: 0,
    ...overrides,
  };
}

const ROW: TenantBranding = {
  organization_id: "org1",
  slug: "vila-oana",
  organizationName: "Vila Oana SRL",
  logoUrl: null,
  logoAltText: "Vila Oana SRL",
  loginImageUrl: "https://cdn.example.com/login.jpg",
  loginImageAlt: "Villa exterior",
  tagline: "Premium villa experiences.",
  primaryColor: "#4F46E5",
  faviconUrl: null,
  created_at: new Date("2026-01-01T00:00:00.000Z"),
  updated_at: new Date("2026-01-02T00:00:00.000Z"),
};

describe("BrandingService", () => {
  let service: BrandingService;
  let repository: jest.Mocked<BrandingRepository>;

  beforeEach(() => {
    repository = {
      findByOrgId: jest.fn(),
      findBySlug: jest.fn(),
      updateByOrgId: jest.fn(),
    } as unknown as jest.Mocked<BrandingRepository>;
    service = new BrandingService(repository);
  });

  describe("getByOrgId", () => {
    it("returns the mapped branding for the caller's own org", async () => {
      repository.findByOrgId.mockResolvedValue(ROW);
      const result = await service.getByOrgId("org1", user());
      expect(result.organizationId).toBe("org1");
      expect(result.slug).toBe("vila-oana");
      expect(result).not.toHaveProperty("created_at");
    });

    it("throws 403 when a non-sysadmin requests another org's branding", async () => {
      await expect(service.getByOrgId("org2", user())).rejects.toBeInstanceOf(ForbiddenException);
      expect(repository.findByOrgId).not.toHaveBeenCalled();
    });

    it("allows SYSTEM_ADMINISTRATOR to read any org's branding", async () => {
      repository.findByOrgId.mockResolvedValue(ROW);
      const result = await service.getByOrgId(
        "org1",
        user({ role: "SYSTEM_ADMINISTRATOR", organization_id: null }),
      );
      expect(result.organizationId).toBe("org1");
    });

    it("throws 404 when no branding row exists for the org", async () => {
      repository.findByOrgId.mockResolvedValue(null);
      await expect(service.getByOrgId("org1", user())).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe("updateByOrgId", () => {
    it("updates and returns the mapped branding", async () => {
      repository.updateByOrgId.mockResolvedValue({ ...ROW, tagline: "Updated" });
      const result = await service.updateByOrgId("org1", { tagline: "Updated" }, user());
      expect(result.tagline).toBe("Updated");
      expect(repository.updateByOrgId).toHaveBeenCalledWith("org1", { tagline: "Updated" });
    });

    it("throws 403 for a non-sysadmin updating another org", async () => {
      await expect(
        service.updateByOrgId("org2", { tagline: "x" }, user()),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(repository.updateByOrgId).not.toHaveBeenCalled();
    });

    it("throws 409 when the new slug is already used by a different org", async () => {
      repository.findBySlug.mockResolvedValue({ ...ROW, organization_id: "org2" });
      await expect(
        service.updateByOrgId("org1", { slug: "sunset" }, user()),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(repository.updateByOrgId).not.toHaveBeenCalled();
    });

    it("allows reusing the org's own current slug", async () => {
      repository.findBySlug.mockResolvedValue(ROW);
      repository.updateByOrgId.mockResolvedValue(ROW);
      await expect(
        service.updateByOrgId("org1", { slug: "vila-oana" }, user()),
      ).resolves.toBeDefined();
    });

    it("throws 404 when the org has no branding row to update", async () => {
      repository.updateByOrgId.mockResolvedValue(null);
      await expect(
        service.updateByOrgId("org1", { tagline: "x" }, user()),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe("getBySlug", () => {
    it("returns the mapped branding when the slug exists", async () => {
      repository.findBySlug.mockResolvedValue(ROW);
      const result = await service.getBySlug("vila-oana");
      expect(result.organizationId).toBe("org1");
    });

    it("returns DEFAULT_BRANDING when no org owns the slug", async () => {
      repository.findBySlug.mockResolvedValue(null);
      const result = await service.getBySlug("unknown-slug");
      expect(result).toEqual(DEFAULT_BRANDING);
    });
  });
});
