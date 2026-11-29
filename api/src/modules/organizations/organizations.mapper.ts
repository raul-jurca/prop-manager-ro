import type { Organization, TenantBranding, User } from "@prisma/client";
import { SuperUserRef, SystemOrganization, TenantBrandingView } from "./organizations.types";

export function toDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function toBrandingView(branding: TenantBranding): TenantBrandingView {
  return {
    organizationId: branding.organization_id,
    slug: branding.slug,
    organizationName: branding.organizationName,
    logoUrl: branding.logoUrl,
    logoAltText: branding.logoAltText,
    loginImageUrl: branding.loginImageUrl,
    loginImageAlt: branding.loginImageAlt,
    tagline: branding.tagline,
    primaryColor: branding.primaryColor,
    faviconUrl: branding.faviconUrl,
  };
}

export function toSuperUserRef(user: User): SuperUserRef {
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    avatarInitials: user.avatarInitials,
    assignedSince: toDateOnly(user.created_at),
  };
}

export interface DerivedOrgData {
  ownerCount: number;
  superUser: User | null;
  branding: TenantBranding;
}

export function toSystemOrganization(
  org: Organization,
  derived: DerivedOrgData,
): SystemOrganization {
  return {
    id: org.id,
    name: org.name,
    cui: org.cui,
    legalForm: org.legalForm,
    registrationNumber: org.registrationNumber,
    address: org.address,
    city: org.city,
    county: org.county,
    contactEmail: org.contactEmail,
    contactPhone: org.contactPhone,
    website: org.website,
    subdomain: org.subdomain,
    plan: org.plan,
    maxUsers: org.maxUsers,
    currentUserCount: org.currentUserCount,
    maxProperties: org.maxProperties,
    maxListingsPerProperty: org.maxListingsPerProperty,
    status: org.status,
    createdAt: toDateOnly(org.created_at),
    totalUsers: org.currentUserCount,
    totalOwners: derived.ownerCount,
    superUser: derived.superUser ? toSuperUserRef(derived.superUser) : null,
    billingEmail: org.billingEmail,
    renewalDate: toDateOnly(org.renewalDate),
    billingStatus: org.billingStatus,
    internalNotes: org.internalNotes,
    branding: toBrandingView(derived.branding),
  };
}
