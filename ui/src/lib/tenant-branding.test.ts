import { describe, expect, it } from "vitest";
import { resolveBrandingSource } from "@/lib/tenant-branding";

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
