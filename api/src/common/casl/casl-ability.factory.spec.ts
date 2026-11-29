import { CaslAbilityFactory } from "./casl-ability.factory";
import { AccessTokenPayload } from "../../modules/auth/auth.types";

function user(role: AccessTokenPayload["role"]): AccessTokenPayload {
  return {
    sub: "u1",
    email: "a@b.ro",
    role,
    organization_id: role === "SYSTEM_ADMINISTRATOR" ? null : "org1",
    sid: "s1",
    type: "access",
    iat: 0,
    exp: 0,
  };
}

describe("CaslAbilityFactory", () => {
  const factory = new CaslAbilityFactory();

  it("gives SYSTEM_ADMINISTRATOR manage all", () => {
    const ability = factory.createForUser(user("SYSTEM_ADMINISTRATOR"));
    expect(ability.can("manage", "all")).toBe(true);
    expect(ability.can("delete", "Organization")).toBe(true);
  });

  it("lets ORG_ADMIN manage Users and Listings but not manage all", () => {
    const ability = factory.createForUser(user("ORG_ADMIN"));
    expect(ability.can("manage", "User")).toBe(true);
    expect(ability.can("manage", "Listing")).toBe(true);
    expect(ability.can("manage", "all")).toBe(false);
  });

  it("lets AGENT read/update Listing but not delete Organization", () => {
    const ability = factory.createForUser(user("AGENT"));
    expect(ability.can("update", "Listing")).toBe(true);
    expect(ability.can("delete", "Organization")).toBe(false);
  });

  it("lets OWNER read+write their Property (per §3) but not touch admin subjects", () => {
    const ability = factory.createForUser(user("OWNER"));
    expect(ability.can("read", "Property")).toBe(true);
    expect(ability.can("update", "Property")).toBe(true);
    expect(ability.can("create", "Property")).toBe(true);
    expect(ability.can("read", "Report")).toBe(true);
    expect(ability.can("manage", "Organization")).toBe(false);
    expect(ability.can("read", "AuditLog")).toBe(false);
  });

  it("gives PUBLISHING_MANAGER read Property/Branding, update Listing, manage OtaSync", () => {
    const ability = factory.createForUser(user("PUBLISHING_MANAGER"));
    expect(ability.can("read", "Property")).toBe(true);
    expect(ability.can("read", "TenantBranding")).toBe(true);
    expect(ability.can("update", "Listing")).toBe(true);
    expect(ability.can("manage", "OtaSync")).toBe(true);
    expect(ability.can("read", "Report")).toBe(false);
  });

  it("gives every authenticated role read TenantBranding (branding GET is any-role)", () => {
    for (const role of [
      "ORG_ADMIN",
      "PUBLISHING_MANAGER",
      "AGENT",
      "OWNER",
      "DEVELOPER",
    ] as const) {
      expect(factory.createForUser(user(role)).can("read", "TenantBranding")).toBe(true);
    }
  });

  it("lets ORG_ADMIN and PUBLISHING_MANAGER manage Booking and MessageThread", () => {
    for (const role of ["ORG_ADMIN", "PUBLISHING_MANAGER"] as const) {
      const ability = factory.createForUser(user(role));
      expect(ability.can("manage", "Booking")).toBe(true);
      expect(ability.can("create", "Booking")).toBe(true);
      expect(ability.can("manage", "MessageThread")).toBe(true);
    }
  });

  it("lets AGENT and OWNER read Booking (no writes) and manage MessageThread", () => {
    for (const role of ["AGENT", "OWNER"] as const) {
      const ability = factory.createForUser(user(role));
      expect(ability.can("read", "Booking")).toBe(true);
      expect(ability.can("create", "Booking")).toBe(false);
      expect(ability.can("update", "Booking")).toBe(false);
      expect(ability.can("manage", "MessageThread")).toBe(true);
    }
  });

  it("gives DEVELOPER no Booking or MessageThread access", () => {
    const ability = factory.createForUser(user("DEVELOPER"));
    expect(ability.can("read", "Booking")).toBe(false);
    expect(ability.can("read", "MessageThread")).toBe(false);
  });
});
