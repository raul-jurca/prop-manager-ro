import { describe, expect, it } from "vitest";
import { deriveOrganizationLimits } from "@/lib/organization-limits";

const org = (maxUsers: number, currentUserCount: number) => ({
  id: "sysorg-1",
  name: "Vila Oana SRL",
  maxUsers,
  currentUserCount,
});

describe("deriveOrganizationLimits", () => {
  it("healthy below 90 %", () => {
    expect(deriveOrganizationLimits(org(300, 150), "x")).toEqual({
      organizationId: "sysorg-1",
      organizationName: "Vila Oana SRL",
      maxUsers: 300,
      currentUserCount: 150,
      remainingSlots: 150,
      usagePercent: 50,
      isAtLimit: false,
      isNearLimit: false,
      canAddUser: true,
      limitStatus: "healthy",
    });
  });

  it("near at 90 % and above while below the limit", () => {
    const limits = deriveOrganizationLimits(org(100, 90), "x");
    expect(limits).toMatchObject({ isNearLimit: true, canAddUser: true, limitStatus: "near" });
    expect(deriveOrganizationLimits(org(300, 287), "x")).toMatchObject({
      usagePercent: 96,
      remainingSlots: 13,
      limitStatus: "near",
    });
  });

  it("full at the limit", () => {
    expect(deriveOrganizationLimits(org(300, 300), "x")).toMatchObject({
      isAtLimit: true,
      isNearLimit: false,
      canAddUser: false,
      remainingSlots: 0,
      limitStatus: "full",
    });
  });

  it("a missing organization is full and locked, named after the fallback", () => {
    expect(deriveOrganizationLimits(null, "Acme")).toMatchObject({
      organizationId: null,
      organizationName: "Acme",
      canAddUser: false,
      limitStatus: "full",
    });
  });

  it("maxUsers 0 is full with 0 % usage", () => {
    expect(deriveOrganizationLimits(org(0, 0), "x")).toMatchObject({
      usagePercent: 0,
      isAtLimit: true,
      canAddUser: false,
      limitStatus: "full",
    });
  });
});
