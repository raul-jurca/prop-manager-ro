import { buildTenantWhere, TENANT_SCOPED_MODELS } from "./prisma-tenant.extension";
import { runWithBypass, runWithTenant } from "./tenant-context";

describe("prisma-tenant.extension helpers", () => {
  it("lists Listing and Property as tenant-scoped, Organization as not", () => {
    expect(TENANT_SCOPED_MODELS.has("Listing")).toBe(true);
    expect(TENANT_SCOPED_MODELS.has("Property")).toBe(true);
    expect(TENANT_SCOPED_MODELS.has("Organization")).toBe(false);
  });

  it("merges an organization_id filter into an existing where", () => {
    runWithTenant({ organizationId: "org1", isSysAdmin: false, bypass: false }, () => {
      const where = buildTenantWhere({ status: "DRAFT" });
      expect(where).toEqual({ status: "DRAFT", organization_id: "org1" });
    });
  });

  it("returns the where unchanged under bypass", () => {
    runWithBypass(() => {
      const where = buildTenantWhere({ status: "DRAFT" });
      expect(where).toEqual({ status: "DRAFT" });
    });
  });
});
