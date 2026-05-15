import type { Role } from "@/lib/roles";

export type ListingStatus =
  | "DRAFT"
  | "IN_PROGRESS"
  | "READY_FOR_APPROVAL"
  | "PENDING_APPROVAL"
  | "APPROVED"
  | "LIVE"
  | "RETURNED_TO_AGENT"
  | "SUSPENDED"
  | "ARCHIVED";

export type PropertyStatus = "ACTIVE" | "INACTIVE" | "ONBOARDING";

export interface Organization {
  id: string;
  name: string;
  cui: string;
  city: string;
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  organization_id: string;
  avatar_initials: string;
}

export interface Property {
  id: string;
  name: string;
  address: string;
  city: string;
  owner_id: string;
  organization_id: string;
  status: PropertyStatus;
  thumbnail_url: string;
}

export interface Listing {
  id: string;
  property_id: string;
  title: string;
  status: ListingStatus;
  assigned_agent_id: string;
  updated_at: string;
  ota_platforms: string[];
}

export const organizations: Organization[] = [
  { id: "org-1", name: "Vila Oana SRL", cui: "RO12345678", city: "Brașov" },
  { id: "org-2", name: "Sunset Apartments SRL", cui: "RO87654321", city: "București" },
];

export const users: User[] = [
  {
    id: "user-owner",
    name: "Andrei Popescu",
    email: "andrei@vilaoana.ro",
    role: "OWNER",
    organization_id: "org-1",
    avatar_initials: "AP",
  },
  {
    id: "user-agent",
    name: "Maria Ionescu",
    email: "maria@sunsetapartments.ro",
    role: "AGENT",
    organization_id: "org-2",
    avatar_initials: "MI",
  },
  {
    id: "user-publisher",
    name: "Cristian Dumitru",
    email: "cristian@vilaoana.ro",
    role: "PUBLISHING_MANAGER",
    organization_id: "org-1",
    avatar_initials: "CD",
  },
  {
    id: "user-super",
    name: "Elena Vasile",
    email: "elena@staymanager.ro",
    role: "SUPER_USER",
    organization_id: "org-2",
    avatar_initials: "EV",
  },
  {
    id: "user-dev",
    name: "Radu Marin",
    email: "radu@staymanager.ro",
    role: "DEVELOPER",
    organization_id: "org-2",
    avatar_initials: "RM",
  },
];

export const properties: Property[] = [
  {
    id: "prop-1",
    name: "Vila Oana - Poiana Brașov",
    address: "Strada Poiana Soarelui 12",
    city: "Poiana Brașov",
    owner_id: "user-owner",
    organization_id: "org-1",
    status: "ACTIVE",
    thumbnail_url: "https://picsum.photos/seed/vila-oana-pb/600/400",
  },
  {
    id: "prop-2",
    name: "Apartament Centrul Vechi",
    address: "Strada Lipscani 45, ap. 7",
    city: "București",
    owner_id: "user-owner",
    organization_id: "org-2",
    status: "ACTIVE",
    thumbnail_url: "https://picsum.photos/seed/centrul-vechi/600/400",
  },
  {
    id: "prop-3",
    name: "Studio Herastrău",
    address: "Bulevardul Aviatorilor 88",
    city: "București",
    owner_id: "user-owner",
    organization_id: "org-2",
    status: "ONBOARDING",
    thumbnail_url: "https://picsum.photos/seed/herastrau/600/400",
  },
  {
    id: "prop-4",
    name: "Casa Sibiu - Piața Mare",
    address: "Piața Mare 4",
    city: "Sibiu",
    owner_id: "user-owner",
    organization_id: "org-1",
    status: "INACTIVE",
    thumbnail_url: "https://picsum.photos/seed/casa-sibiu/600/400",
  },
];

export const listings: Listing[] = [
  {
    id: "list-1",
    property_id: "prop-1",
    title: "Vila Oana - cazare premium Poiana Brașov",
    status: "LIVE",
    assigned_agent_id: "user-agent",
    updated_at: "2025-05-10",
    ota_platforms: ["Booking", "Airbnb"],
  },
  {
    id: "list-2",
    property_id: "prop-2",
    title: "Apartament boutique Centrul Vechi",
    status: "PENDING_APPROVAL",
    assigned_agent_id: "user-agent",
    updated_at: "2025-05-13",
    ota_platforms: [],
  },
  {
    id: "list-3",
    property_id: "prop-3",
    title: "Studio modern lângă Herăstrău",
    status: "IN_PROGRESS",
    assigned_agent_id: "user-agent",
    updated_at: "2025-05-14",
    ota_platforms: [],
  },
  {
    id: "list-4",
    property_id: "prop-4",
    title: "Casă tradițională în centrul Sibiului",
    status: "RETURNED_TO_AGENT",
    assigned_agent_id: "user-agent",
    updated_at: "2025-05-09",
    ota_platforms: [],
  },
  {
    id: "list-5",
    property_id: "prop-1",
    title: "Vila Oana - pachet sezon de iarnă",
    status: "READY_FOR_APPROVAL",
    assigned_agent_id: "user-agent",
    updated_at: "2025-05-12",
    ota_platforms: [],
  },
  {
    id: "list-6",
    property_id: "prop-2",
    title: "Apartament Lipscani - listare arhivată",
    status: "ARCHIVED",
    assigned_agent_id: "user-agent",
    updated_at: "2025-03-01",
    ota_platforms: ["Booking"],
  },
];

export function getUserByRole(role: Role): User {
  const user = users.find((u) => u.role === role);
  if (!user) throw new Error(`No mock user for role ${role}`);
  return user;
}

export function getOrganization(id: string): Organization | undefined {
  return organizations.find((o) => o.id === id);
}
