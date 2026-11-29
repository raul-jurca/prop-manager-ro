import { describe, expect, it } from "vitest";
import {
  toBrandingPatch,
  toOrgAdminPatch,
  toOrganizationPayload,
} from "@/lib/organization-payload";
import { getSystemOrganizations } from "@/data/mock-system-organizations";

const org = getSystemOrganizations()[0];

describe("organization payloads", () => {
  it("toOrganizationPayload strips assigned and derived fields", () => {
    const payload = toOrganizationPayload(org);

    for (const key of [
      "id",
      "createdAt",
      "totalUsers",
      "totalOwners",
      "superUser",
      "currentUserCount",
    ]) {
      expect(payload).not.toHaveProperty(key);
    }
    expect(payload.branding).not.toHaveProperty("organizationId");
    expect(payload).toMatchObject({ name: org.name, cui: org.cui, maxUsers: org.maxUsers });
    expect(payload.branding.slug).toBe(org.branding.slug);
  });

  it("toBrandingPatch drops organizationId only", () => {
    const patch = toBrandingPatch(org.branding);
    expect(patch).not.toHaveProperty("organizationId");
    expect(Object.keys(patch)).toHaveLength(Object.keys(org.branding).length - 1);
  });

  it("toOrgAdminPatch keeps only changed editable fields", () => {
    const draft = { ...org, name: "Renamed SRL", city: "Sibiu", cui: "RO000", plan: "Basic" };
    expect(toOrgAdminPatch(draft, org)).toEqual({ name: "Renamed SRL", city: "Sibiu" });
    expect(toOrgAdminPatch(org, org)).toEqual({});
  });
});
