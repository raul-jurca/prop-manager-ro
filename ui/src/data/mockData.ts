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
export type PropertyType = "Apartament" | "Vilă" | "Cameră";

export interface Organization {
  id: string;
  name: string;
  cui: string;
  city: string;
  subdomain?: string;
  plan?: "Basic" | "Starter" | "Pro" | "Enterprise";
  status?: "ACTIVE" | "SUSPENDED" | "PENDING";
}

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  /** Empty string for platform-level users (e.g. SYSTEM_ADMINISTRATOR). */
  organization_id: string;
  avatar_initials: string;
  status?: "ACTIVE" | "INACTIVE" | "INVITED" | "REMOVED";
  last_active?: string;
  // Extended fields for "Add User" flow
  firstName?: string;
  lastName?: string;
  phone?: string | null;
  avatarUrl?: string | null;
  mfaMethod?: "email" | "phone";
  createdAt?: string;
  lastLoginAt?: string | null;
}

export interface Property {
  id: string;
  name: string;
  address: string;
  city: string;
  county: string;
  owner_id: string;
  organization_id: string;
  status: PropertyStatus;
  thumbnail_url: string;
  property_type: PropertyType;
  rooms?: number;
  bathrooms?: number;
  max_guests?: number;
  floor_area?: number;
}

export interface Listing {
  id: string;
  property_id: string;
  title: string;
  status: ListingStatus;
  assigned_agent_id: string;
  updated_at: string;
  ota_platforms: string[];
  return_reason?: string;
}

export const organizations: Organization[] = [
  {
    id: "org-1",
    name: "Vila Oana SRL",
    cui: "RO12345678",
    city: "Brașov",
    plan: "Pro",
    status: "ACTIVE",
  },
  {
    id: "org-2",
    name: "Sunset Apartments SRL",
    cui: "RO87654321",
    city: "București",
    plan: "Enterprise",
    status: "ACTIVE",
  },
];

export const users: User[] = [
  {
    id: "user_sysadmin_001",
    name: "System Admin",
    email: "sysadmin@platform.internal",
    role: "SYSTEM_ADMINISTRATOR",
    organization_id: "",
    avatar_initials: "SA",
    status: "ACTIVE",
    last_active: "2025-05-15",
  },
  {
    id: "user-owner",
    name: "Andrei Popescu",
    email: "andrei@vilaoana.ro",
    role: "OWNER",
    organization_id: "org-1",
    avatar_initials: "AP",
    status: "ACTIVE",
    last_active: "2025-05-14",
  },
  {
    id: "user-agent",
    name: "Maria Ionescu",
    email: "maria@sunsetapartments.ro",
    role: "AGENT",
    organization_id: "org-2",
    avatar_initials: "MI",
    status: "ACTIVE",
    last_active: "2025-05-15",
  },
  {
    id: "user-publisher",
    name: "Cristian Dumitru",
    email: "cristian@vilaoana.ro",
    role: "PUBLISHING_MANAGER",
    organization_id: "org-1",
    avatar_initials: "CD",
    status: "ACTIVE",
    last_active: "2025-05-15",
  },
  {
    id: "user-super",
    name: "Elena Vasile",
    email: "elena@vilaoana.ro",
    role: "ORG_ADMIN",
    organization_id: "org-1",
    avatar_initials: "EV",
    status: "ACTIVE",
    last_active: "2025-05-15",
  },
  {
    id: "user-dev",
    name: "Radu Marin",
    email: "radu@staymanager.ro",
    role: "DEVELOPER",
    organization_id: "org-2",
    avatar_initials: "RM",
    status: "INACTIVE",
    last_active: "2025-04-28",
  },
  {
    id: "user-agent-2",
    name: "Ioana Stan",
    email: "ioana@vilaoana.ro",
    role: "AGENT",
    organization_id: "org-1",
    avatar_initials: "IS",
    status: "ACTIVE",
    last_active: "2025-05-13",
  },
  {
    id: "user-owner-2",
    name: "Mihai Georgescu",
    email: "mihai@sunsetapartments.ro",
    role: "OWNER",
    organization_id: "org-2",
    avatar_initials: "MG",
    status: "ACTIVE",
    last_active: "2025-05-12",
  },
  {
    id: "user-publisher-2",
    name: "Diana Toma",
    email: "diana@sunsetapartments.ro",
    role: "PUBLISHING_MANAGER",
    organization_id: "org-2",
    avatar_initials: "DT",
    status: "INACTIVE",
    last_active: "2025-04-20",
  },
];

export const properties: Property[] = [
  {
    id: "prop-1",
    name: "Vila Oana - Poiana Brașov",
    address: "Strada Poiana Soarelui 12",
    city: "Poiana Brașov",
    county: "Brașov",
    owner_id: "user-owner",
    organization_id: "org-1",
    status: "ACTIVE",
    thumbnail_url: "https://picsum.photos/seed/vila-oana-pb/600/400",
    property_type: "Vilă",
    rooms: 4,
    bathrooms: 3,
    max_guests: 8,
    floor_area: 180,
  },
  {
    id: "prop-2",
    name: "Apartament Centrul Vechi",
    address: "Strada Lipscani 45, ap. 7",
    city: "București",
    county: "București",
    owner_id: "user-owner",
    organization_id: "org-2",
    status: "ACTIVE",
    thumbnail_url: "https://picsum.photos/seed/centrul-vechi/600/400",
    property_type: "Apartament",
    rooms: 2,
    bathrooms: 1,
    max_guests: 4,
    floor_area: 65,
  },
  {
    id: "prop-3",
    name: "Studio Herastrău",
    address: "Bulevardul Aviatorilor 88",
    city: "București",
    county: "București",
    owner_id: "user-owner",
    organization_id: "org-2",
    status: "ONBOARDING",
    thumbnail_url: "https://picsum.photos/seed/herastrau/600/400",
    property_type: "Apartament",
    rooms: 1,
    bathrooms: 1,
    max_guests: 2,
    floor_area: 38,
  },
  {
    id: "prop-4",
    name: "Casa Sibiu - Piața Mare",
    address: "Piața Mare 4",
    city: "Sibiu",
    county: "Sibiu",
    owner_id: "user-owner",
    organization_id: "org-1",
    status: "INACTIVE",
    thumbnail_url: "https://picsum.photos/seed/casa-sibiu/600/400",
    property_type: "Vilă",
    rooms: 3,
    bathrooms: 2,
    max_guests: 6,
    floor_area: 120,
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
    return_reason:
      "Pozele din dormitor sunt prea întunecate și nu se vede clar mobilierul. Te rog reîncarcă poze făcute pe timpul zilei cu lumină naturală. De asemenea, descrierea trebuie să menționeze parcarea disponibilă și distanța față de centrul vechi.",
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

/** Demo nightly base price (RON) per listing — shown on `/manager/ota`. */
export const listingDefaultPrices: Record<string, number> = {
  "list-1": 189,
  "list-2": 245,
  "list-5": 320,
  "list-6": 160,
};

export function getUserByRole(role: Role): User {
  const user = users.find((u) => u.role === role);
  if (!user) throw new Error(`No mock user for role ${role}`);
  return user;
}

export function getOrganization(id: string): Organization | undefined {
  return organizations.find((o) => o.id === id);
}

let nextPropId = 5;
export function addProperty(property: Omit<Property, "id" | "status" | "thumbnail_url">): Property {
  const newProp: Property = {
    ...property,
    id: `prop-${nextPropId++}`,
    status: "ONBOARDING",
    thumbnail_url: `https://picsum.photos/seed/prop-${nextPropId - 1}/600/400`,
  };
  properties.push(newProp);
  return newProp;
}

export interface PropertyMessage {
  id: string;
  property_id: string;
  from_user_id: string;
  message: string;
  sent_at: string;
}

export const propertyMessages: PropertyMessage[] = [];

let nextMsgId = 1;
export function addPropertyMessage(
  property_id: string,
  from_user_id: string,
  message: string,
): PropertyMessage {
  const msg: PropertyMessage = {
    id: `msg-${nextMsgId++}`,
    property_id,
    from_user_id,
    message,
    sent_at: new Date().toISOString(),
  };
  propertyMessages.push(msg);
  return msg;
}

export const USERS_UPDATE_EVENT = "users-list-change";
function emitUsersChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(USERS_UPDATE_EVENT));
  }
}

export function addUserToMock(user: User): User {
  users.unshift(user);
  emitUsersChange();
  return user;
}

export function removeUserFromMock(id: string): User | null {
  const idx = users.findIndex((u) => u.id === id);
  if (idx === -1) return null;
  const [removed] = users.splice(idx, 1);
  emitUsersChange();
  return removed;
}

export function updateUserInMock(id: string, patch: Partial<User>): User | null {
  const idx = users.findIndex((u) => u.id === id);
  if (idx === -1) return null;
  users[idx] = { ...users[idx], ...patch };
  emitUsersChange();
  return users[idx];
}
