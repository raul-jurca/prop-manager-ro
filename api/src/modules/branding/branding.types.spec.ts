import type { TenantBranding } from "@prisma/client";
import { DEFAULT_BRANDING, toTenantBrandingResponse } from "./branding.types";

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

describe("toTenantBrandingResponse", () => {
  it("maps organization_id to organizationId and drops internal timestamps", () => {
    const result = toTenantBrandingResponse(ROW);
    expect(result).toEqual({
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
    });
    expect(result).not.toHaveProperty("created_at");
    expect(result).not.toHaveProperty("updated_at");
  });
});

describe("DEFAULT_BRANDING", () => {
  it("uses 'default' for both organizationId and slug", () => {
    expect(DEFAULT_BRANDING.organizationId).toBe("default");
    expect(DEFAULT_BRANDING.slug).toBe("default");
    expect(DEFAULT_BRANDING.primaryColor).toBe("#4F46E5");
  });
});
