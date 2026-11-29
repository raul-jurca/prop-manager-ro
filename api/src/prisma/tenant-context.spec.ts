import { getTenantStore, runWithBypass, runWithTenant } from "./tenant-context";

describe("tenant-context", () => {
  it("exposes the store inside runWithTenant", () => {
    runWithTenant({ organizationId: "org1", isSysAdmin: false, bypass: false }, () => {
      expect(getTenantStore()?.organizationId).toBe("org1");
      expect(getTenantStore()?.bypass).toBe(false);
    });
  });

  it("sets bypass inside runWithBypass", () => {
    runWithBypass(() => {
      expect(getTenantStore()?.bypass).toBe(true);
    });
  });

  it("has no store outside any run scope", () => {
    expect(getTenantStore()).toBeUndefined();
  });
});
