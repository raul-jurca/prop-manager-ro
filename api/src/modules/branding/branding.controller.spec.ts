import { AccessTokenPayload } from "../auth/auth.types";
import { BrandingController } from "./branding.controller";
import { BrandingService } from "./branding.service";
import { TenantBrandingResponse } from "./branding.types";

const RESPONSE: TenantBrandingResponse = {
  organizationId: "org1",
  slug: "vila-oana",
  organizationName: "Vila Oana SRL",
  logoUrl: null,
  logoAltText: "Vila Oana SRL",
  loginImageUrl: "https://cdn.example.com/login.jpg",
  loginImageAlt: "Villa exterior",
  tagline: "Premium villa experiences.",
  primaryColor: "#4F46E5",
  faviconUrl: null,
};

const USER: AccessTokenPayload = {
  sub: "u1",
  email: "a@b.ro",
  role: "ORG_ADMIN",
  organization_id: "org1",
  sid: "s1",
  type: "access",
  iat: 0,
  exp: 0,
};

describe("BrandingController", () => {
  let controller: BrandingController;
  let service: jest.Mocked<BrandingService>;

  beforeEach(() => {
    service = {
      getByOrgId: jest.fn(),
      updateByOrgId: jest.fn(),
      getBySlug: jest.fn(),
    } as unknown as jest.Mocked<BrandingService>;
    controller = new BrandingController(service);
  });

  it("delegates GET /:orgId to the service with the caller", async () => {
    service.getByOrgId.mockResolvedValue(RESPONSE);
    const result = await controller.getByOrgId("org1", USER);
    expect(service.getByOrgId).toHaveBeenCalledWith("org1", USER);
    expect(result).toBe(RESPONSE);
  });

  it("delegates PATCH /:orgId to the service with dto and caller", async () => {
    service.updateByOrgId.mockResolvedValue(RESPONSE);
    const result = await controller.updateByOrgId("org1", { tagline: "x" }, USER);
    expect(service.updateByOrgId).toHaveBeenCalledWith("org1", { tagline: "x" }, USER);
    expect(result).toBe(RESPONSE);
  });

  it("delegates GET /by-slug/:slug to the service without a caller", async () => {
    service.getBySlug.mockResolvedValue(RESPONSE);
    const result = await controller.getBySlug("vila-oana");
    expect(service.getBySlug).toHaveBeenCalledWith("vila-oana");
    expect(result).toBe(RESPONSE);
  });
});
