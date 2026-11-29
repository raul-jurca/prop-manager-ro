import { BillingStatus, LegalForm, OrgPlan, OrgStatus } from "@prisma/client";

export interface SuperUserRef {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  avatarInitials: string;
  assignedSince: string; // ISO date, YYYY-MM-DD
}

export interface TenantBrandingView {
  organizationId: string;
  slug: string;
  organizationName: string;
  logoUrl: string | null;
  logoAltText: string;
  loginImageUrl: string;
  loginImageAlt: string;
  tagline: string;
  primaryColor: string;
  faviconUrl: string | null;
}

/** Wire shape — mirrors `../ui/src/data/mock-system-organizations.ts` → `SystemOrganization` exactly. */
export interface SystemOrganization {
  id: string;
  name: string;
  cui: string;
  legalForm: LegalForm;
  registrationNumber: string;
  address: string;
  city: string;
  county: string;
  contactEmail: string;
  contactPhone: string;
  website: string;
  subdomain: string;
  plan: OrgPlan;
  maxUsers: number;
  currentUserCount: number;
  maxProperties: number;
  maxListingsPerProperty: number;
  status: OrgStatus;
  createdAt: string; // YYYY-MM-DD
  totalUsers: number;
  totalOwners: number;
  superUser: SuperUserRef | null;
  billingEmail: string;
  renewalDate: string; // YYYY-MM-DD
  billingStatus: BillingStatus;
  internalNotes: string;
  branding: TenantBrandingView;
}

export const PLAN_DEFAULT_MAX_USERS: Record<OrgPlan, number> = {
  Basic: 100,
  Pro: 300,
  Enterprise: 1000,
};
