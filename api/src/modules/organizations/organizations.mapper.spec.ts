import type { Organization, TenantBranding, User } from "@prisma/client";
import { toDateOnly, toSystemOrganization } from "./organizations.mapper";

function org(overrides: Partial<Organization> = {}): Organization {
  return {
    id: "org1",
    name: "Test SRL",
    cui: "RO1",
    legalForm: "SRL",
    registrationNumber: "J1",
    address: "Str 1",
    city: "Cluj",
    county: "Cluj",
    contactEmail: "a@b.ro",
    contactPhone: "+40",
    website: "https://a.ro",
    subdomain: "test",
    plan: "Basic",
    maxUsers: 100,
    currentUserCount: 5,
    maxProperties: -1,
    maxListingsPerProperty: 50,
    status: "ACTIVE",
    billingEmail: "b@a.ro",
    renewalDate: new Date("2026-01-01T00:00:00.000Z"),
    billingStatus: "UP_TO_DATE",
    internalNotes: "",
    deletedAt: null,
    created_at: new Date("2024-01-05T10:00:00.000Z"),
    updated_at: new Date("2024-01-05T10:00:00.000Z"),
    ...overrides,
  } as Organization;
}

function branding(overrides: Partial<TenantBranding> = {}): TenantBranding {
  return {
    organization_id: "org1",
    slug: "test",
    organizationName: "Test SRL",
    logoUrl: null,
    logoAltText: "Test SRL",
    loginImageUrl: "https://img",
    loginImageAlt: "alt",
    tagline: "tag",
    primaryColor: "#4F46E5",
    faviconUrl: null,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  } as TenantBranding;
}

function user(overrides: Partial<User> = {}): User {
  return {
    id: "u1",
    email: "admin@a.ro",
    passwordHash: "x",
    firstName: "Ana",
    lastName: "Pop",
    phone: null,
    avatarUrl: null,
    avatarInitials: "AP",
    role: "ORG_ADMIN",
    status: "ACTIVE",
    mfaMethod: "email",
    lastLoginAt: null,
    lastActivityAt: null,
    organization_id: "org1",
    created_at: new Date("2024-01-06T00:00:00.000Z"),
    updated_at: new Date(),
    ...overrides,
  } as User;
}

describe("organizations mapper", () => {
  it("formats a Date as YYYY-MM-DD", () => {
    expect(toDateOnly(new Date("2024-01-05T10:00:00.000Z"))).toBe("2024-01-05");
  });

  it("maps a full organization + derived data to SystemOrganization", () => {
    const view = toSystemOrganization(org(), {
      ownerCount: 3,
      superUser: user(),
      branding: branding(),
    });
    expect(view.id).toBe("org1");
    expect(view.createdAt).toBe("2024-01-05");
    expect(view.renewalDate).toBe("2026-01-01");
    expect(view.totalUsers).toBe(5);
    expect(view.totalOwners).toBe(3);
    expect(view.superUser).toEqual({
      id: "u1",
      firstName: "Ana",
      lastName: "Pop",
      email: "admin@a.ro",
      avatarInitials: "AP",
      assignedSince: "2024-01-06",
    });
    expect(view.branding).toEqual({
      organizationId: "org1",
      slug: "test",
      organizationName: "Test SRL",
      logoUrl: null,
      logoAltText: "Test SRL",
      loginImageUrl: "https://img",
      loginImageAlt: "alt",
      tagline: "tag",
      primaryColor: "#4F46E5",
      faviconUrl: null,
    });
  });

  it("maps a null superUser through", () => {
    const view = toSystemOrganization(org(), {
      ownerCount: 0,
      superUser: null,
      branding: branding(),
    });
    expect(view.superUser).toBeNull();
  });
});
