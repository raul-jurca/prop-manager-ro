import { describe, expect, it } from "vitest";
import {
  applyUploadedBrandingImage,
  DEFAULT_BRANDING,
  resolveBrandingSource,
} from "@/lib/tenant-branding";

const base = { hostSlug: null, orgId: null, demoOrgId: null, useMocks: true };

describe("resolveBrandingSource", () => {
  it("prefers the host slug over everything else", () => {
    expect(
      resolveBrandingSource({ ...base, hostSlug: "demo", orgId: "o1", demoOrgId: "org_002" }),
    ).toEqual({ kind: "slug", key: "demo" });
  });

  it("uses the signed-in user's organization without a host slug", () => {
    expect(resolveBrandingSource({ ...base, orgId: "o1", demoOrgId: "org_002" })).toEqual({
      kind: "org",
      key: "o1",
    });
  });

  it("falls back to the demo org override in mock mode", () => {
    expect(resolveBrandingSource({ ...base, demoOrgId: "org_002" })).toEqual({
      kind: "org",
      key: "org_002",
    });
  });

  it("ignores the demo org override in real mode", () => {
    expect(resolveBrandingSource({ ...base, demoOrgId: "org_002", useMocks: false })).toEqual({
      kind: "default",
      key: "default",
    });
  });

  it("returns the default branding when nothing is known", () => {
    expect(resolveBrandingSource(base)).toEqual({ kind: "default", key: "default" });
  });
});

describe("applyUploadedBrandingImage", () => {
  const draft = { ...DEFAULT_BRANDING, primaryColor: "#123456", tagline: "Unsaved tagline" };

  it("replaces only the logo URL and keeps the other (unsaved) fields", () => {
    const next = applyUploadedBrandingImage(draft, "logo", "https://cdn/logo.svg");
    expect(next).toEqual({ ...draft, logoUrl: "https://cdn/logo.svg" });
    expect(draft.logoUrl).toBeNull();
  });

  it("replaces only the login image URL", () => {
    expect(applyUploadedBrandingImage(draft, "login-image", "https://cdn/login.jpg")).toEqual({
      ...draft,
      loginImageUrl: "https://cdn/login.jpg",
    });
  });
});
