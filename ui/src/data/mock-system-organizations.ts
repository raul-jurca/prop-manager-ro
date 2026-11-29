import type { TenantBranding } from "@/types/tenant-branding.types";
import { getOrganization, organizations as authOrganizations } from "@/data/mockData";

export type SystemOrgStatus = "ACTIVE" | "SUSPENDED" | "PENDING";
export type SystemOrgPlan = "Basic" | "Pro" | "Enterprise";
export type LegalForm = "SRL" | "SA" | "PFA" | "SNC" | "RA" | "Other";
export type BillingStatus = "UP_TO_DATE" | "OVERDUE" | "SUSPENDED";

export interface SuperUserRef {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  avatarInitials: string;
  assignedSince: string; // ISO
}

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
  plan: SystemOrgPlan;
  maxUsers: number;
  /** Total active users in the organization. Drives user-limit UI. */
  currentUserCount: number;
  maxProperties: number; // -1 = unlimited
  maxListingsPerProperty: number;
  status: SystemOrgStatus;
  createdAt: string;
  totalUsers: number;
  totalOwners: number;
  superUser: SuperUserRef | null;
  billingEmail: string;
  renewalDate: string;
  billingStatus: BillingStatus;
  internalNotes: string;
  branding: TenantBranding;
}

const baseBranding = (id: string, name: string, slug: string, color: string): TenantBranding => ({
  organizationId: id,
  slug,
  organizationName: name,
  logoUrl: null,
  logoAltText: name,
  loginImageUrl: "https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=800&q=80",
  loginImageAlt: "Property management",
  tagline: "Your properties, managed with excellence.",
  primaryColor: color,
  faviconUrl: null,
});

let _orgs: SystemOrganization[] = [
  {
    id: "sysorg-1",
    name: "Vila Oana SRL",
    cui: "RO12345678",
    legalForm: "SRL",
    registrationNumber: "J08/123/2018",
    address: "Strada Poiana Soarelui 12",
    city: "Brașov",
    county: "Brașov",
    contactEmail: "contact@vilaoana.ro",
    contactPhone: "+40 722 111 222",
    website: "https://vilaoana.ro",
    subdomain: "viloana",
    plan: "Pro",
    maxUsers: 300,
    currentUserCount: 287,
    maxProperties: -1,
    maxListingsPerProperty: 5,
    status: "ACTIVE",
    createdAt: "2024-09-12",
    totalUsers: 287,
    totalOwners: 12,
    superUser: {
      id: "su-1",
      firstName: "Elena",
      lastName: "Vasile",
      email: "elena@vilaoana.ro",
      avatarInitials: "EV",
      assignedSince: "2025-01-14",
    },
    billingEmail: "billing@vilaoana.ro",
    renewalDate: "2026-09-12",
    billingStatus: "UP_TO_DATE",
    internalNotes: "",
    branding: baseBranding("sysorg-1", "Vila Oana SRL", "viloana", "#4F46E5"),
  },
  {
    id: "sysorg-2",
    name: "Sunset Apartments SRL",
    cui: "RO87654321",
    legalForm: "SRL",
    registrationNumber: "J40/456/2020",
    address: "Bulevardul Aviatorilor 88",
    city: "București",
    county: "București",
    contactEmail: "hello@sunsetapartments.ro",
    contactPhone: "+40 733 222 333",
    website: "https://sunsetapartments.ro",
    subdomain: "sunsetapt",
    plan: "Pro",
    maxUsers: 300,
    currentUserCount: 145,
    maxProperties: -1,
    maxListingsPerProperty: 5,
    status: "ACTIVE",
    createdAt: "2024-06-04",
    totalUsers: 145,
    totalOwners: 41,
    superUser: {
      id: "su-2",
      firstName: "Mihai",
      lastName: "Georgescu",
      email: "mihai@sunsetapartments.ro",
      avatarInitials: "MG",
      assignedSince: "2024-07-01",
    },
    billingEmail: "billing@sunsetapartments.ro",
    renewalDate: "2026-06-04",
    billingStatus: "UP_TO_DATE",
    internalNotes: "Key enterprise account.",
    branding: baseBranding("sysorg-2", "Sunset Apartments SRL", "sunsetapt", "#0EA5E9"),
  },
  {
    id: "sysorg-3",
    name: "Carpathian Stays SA",
    cui: "RO22334455",
    legalForm: "SA",
    registrationNumber: "J22/789/2019",
    address: "Strada Republicii 24",
    city: "Sinaia",
    county: "Prahova",
    contactEmail: "office@carpathianstays.ro",
    contactPhone: "+40 744 333 444",
    website: "https://carpathianstays.ro",
    subdomain: "carpathian",
    plan: "Basic",
    maxUsers: 100,
    currentUserCount: 100,
    maxProperties: -1,
    maxListingsPerProperty: 5,
    status: "ACTIVE",
    createdAt: "2024-11-22",
    totalUsers: 100,
    totalOwners: 9,
    superUser: {
      id: "su-3",
      firstName: "Ioana",
      lastName: "Stan",
      email: "ioana@carpathianstays.ro",
      avatarInitials: "IS",
      assignedSince: "2024-12-01",
    },
    billingEmail: "billing@carpathianstays.ro",
    renewalDate: "2026-11-22",
    billingStatus: "UP_TO_DATE",
    internalNotes: "",
    branding: baseBranding("sysorg-3", "Carpathian Stays SA", "carpathian", "#10B981"),
  },
  {
    id: "sysorg-4",
    name: "Black Sea Rentals PFA",
    cui: "RO99887766",
    legalForm: "PFA",
    registrationNumber: "F13/101/2022",
    address: "Strada Mării 7",
    city: "Constanța",
    county: "Constanța",
    contactEmail: "contact@blacksearentals.ro",
    contactPhone: "+40 755 444 555",
    website: "",
    subdomain: "blacksea",
    plan: "Enterprise",
    maxUsers: 1000,
    currentUserCount: 543,
    maxProperties: -1,
    maxListingsPerProperty: 5,
    status: "PENDING",
    createdAt: "2025-04-18",
    totalUsers: 543,
    totalOwners: 3,
    superUser: null,
    billingEmail: "contact@blacksearentals.ro",
    renewalDate: "2026-04-18",
    billingStatus: "UP_TO_DATE",
    internalNotes: "Awaiting Super User assignment.",
    branding: baseBranding("sysorg-4", "Black Sea Rentals PFA", "blacksea", "#F59E0B"),
  },
  {
    id: "sysorg-5",
    name: "Delta Escapes SRL",
    cui: "RO55443322",
    legalForm: "SRL",
    registrationNumber: "J36/202/2023",
    address: "Strada Dunării 14",
    city: "Tulcea",
    county: "Tulcea",
    contactEmail: "info@deltaescapes.ro",
    contactPhone: "+40 766 555 666",
    website: "https://deltaescapes.ro",
    subdomain: "deltaescapes",
    plan: "Basic",
    maxUsers: 100,
    currentUserCount: 34,
    maxProperties: -1,
    maxListingsPerProperty: 5,
    status: "SUSPENDED",
    createdAt: "2024-03-09",
    totalUsers: 34,
    totalOwners: 4,
    superUser: {
      id: "su-5",
      firstName: "Radu",
      lastName: "Marin",
      email: "radu@deltaescapes.ro",
      avatarInitials: "RM",
      assignedSince: "2024-03-15",
    },
    billingEmail: "billing@deltaescapes.ro",
    renewalDate: "2025-09-09",
    billingStatus: "OVERDUE",
    internalNotes: "Suspended for non-payment.",
    branding: baseBranding("sysorg-5", "Delta Escapes SRL", "deltaescapes", "#EF4444"),
  },
  {
    id: "sysorg-6",
    name: "Transylvania Hosts SRL",
    cui: "RO66778899",
    legalForm: "SRL",
    registrationNumber: "J32/303/2021",
    address: "Piața Mare 4",
    city: "Sibiu",
    county: "Sibiu",
    contactEmail: "contact@transylvaniahosts.ro",
    contactPhone: "+40 777 666 777",
    website: "https://transylvaniahosts.ro",
    subdomain: "transylvania",
    plan: "Pro",
    maxUsers: 300,
    currentUserCount: 201,
    maxProperties: -1,
    maxListingsPerProperty: 5,
    status: "ACTIVE",
    createdAt: "2023-12-01",
    totalUsers: 201,
    totalOwners: 58,
    superUser: {
      id: "su-6",
      firstName: "Diana",
      lastName: "Toma",
      email: "diana@transylvaniahosts.ro",
      avatarInitials: "DT",
      assignedSince: "2024-01-10",
    },
    billingEmail: "billing@transylvaniahosts.ro",
    renewalDate: "2026-12-01",
    billingStatus: "UP_TO_DATE",
    internalNotes: "",
    branding: baseBranding("sysorg-6", "Transylvania Hosts SRL", "transylvania", "#8B5CF6"),
  },
];

export function getSystemOrganizations(): SystemOrganization[] {
  return _orgs;
}

/**
 * The system organization behind an org id: an exact id match first, else the
 * mock auth organization (`org-1`) matched by name (→ `sysorg-1`).
 */
export function findSystemOrgForOrgId(orgId: string): SystemOrganization | undefined {
  const byId = _orgs.find((o) => o.id === orgId);
  if (byId) return byId;
  const name = getOrganization(orgId)?.name;
  return name ? _orgs.find((o) => o.name === name) : undefined;
}

/**
 * The id mock users carry for an org id: the mock auth organization with the
 * same name as the system org (`sysorg-1` → `org-1`), else the id unchanged.
 */
export function mockUserOrgId(orgId: string): string {
  const sysOrg = _orgs.find((o) => o.id === orgId);
  if (!sysOrg) return orgId;
  return authOrganizations.find((o) => o.name === sysOrg.name)?.id ?? orgId;
}

export function upsertSystemOrganization(org: SystemOrganization) {
  const idx = _orgs.findIndex((o) => o.id === org.id);
  if (idx >= 0) _orgs[idx] = org;
  else _orgs.unshift(org);
}

export function deleteSystemOrganization(id: string) {
  _orgs = _orgs.filter((o) => o.id !== id);
}

export function setOrgMaxUsers(id: string, maxUsers: number) {
  const org = _orgs.find((o) => o.id === id);
  if (!org) return;
  org.maxUsers = maxUsers;
}

export function setOrgCurrentUserCount(id: string, count: number) {
  const org = _orgs.find((o) => o.id === id);
  if (!org) return;
  org.currentUserCount = count;
  org.totalUsers = count;
}

export function incrementOrgUserCount(id: string, by = 1) {
  const org = _orgs.find((o) => o.id === id);
  if (!org) return;
  org.currentUserCount = Math.min(org.maxUsers, org.currentUserCount + by);
  org.totalUsers = org.currentUserCount;
}

export function decrementOrgUserCount(id: string, by = 1) {
  const org = _orgs.find((o) => o.id === id);
  if (!org) return;
  org.currentUserCount = Math.max(0, org.currentUserCount - by);
  org.totalUsers = org.currentUserCount;
}

export const ROMANIAN_COUNTIES = [
  "Alba",
  "Arad",
  "Argeș",
  "Bacău",
  "Bihor",
  "Bistrița-Năsăud",
  "Botoșani",
  "Brașov",
  "Brăila",
  "București",
  "Buzău",
  "Caraș-Severin",
  "Călărași",
  "Cluj",
  "Constanța",
  "Covasna",
  "Dâmbovița",
  "Dolj",
  "Galați",
  "Giurgiu",
  "Gorj",
  "Harghita",
  "Hunedoara",
  "Ialomița",
  "Iași",
  "Ilfov",
  "Maramureș",
  "Mehedinți",
  "Mureș",
  "Neamț",
  "Olt",
  "Prahova",
  "Sălaj",
  "Satu Mare",
  "Sibiu",
  "Suceava",
  "Teleorman",
  "Timiș",
  "Tulcea",
  "Vâlcea",
  "Vaslui",
  "Vrancea",
];

export const PLAN_DEFAULT_USERS: Record<SystemOrgPlan, number> = {
  Basic: 100,
  Pro: 300,
  Enterprise: 1000,
};

export const BRAND_COLOR_PRESETS = [
  { name: "Indigo", value: "#4F46E5" },
  { name: "Sky", value: "#0EA5E9" },
  { name: "Emerald", value: "#10B981" },
  { name: "Amber", value: "#F59E0B" },
  { name: "Red", value: "#EF4444" },
];
