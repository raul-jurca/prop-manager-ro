import { Property, PropertyStatus, PropertyType } from "@prisma/client";

export const WIRE_PROPERTY_TYPES = ["Apartament", "Vilă", "Cameră"] as const;
export type WirePropertyType = (typeof WIRE_PROPERTY_TYPES)[number];

const WIRE_TO_DB: Record<WirePropertyType, PropertyType> = {
  Apartament: "Apartament",
  Vilă: "Vila",
  Cameră: "Camera",
};

const DB_TO_WIRE: Record<PropertyType, WirePropertyType> = {
  Apartament: "Apartament",
  Vila: "Vilă",
  Camera: "Cameră",
};

export function toDbPropertyType(wire: WirePropertyType): PropertyType {
  return WIRE_TO_DB[wire];
}

export function toWirePropertyType(db: PropertyType): WirePropertyType {
  return DB_TO_WIRE[db];
}

/** Exact wire shape of `../ui/src/data/mockData.ts` → `Property`. */
export interface PropertyResponse {
  id: string;
  name: string;
  address: string;
  city: string;
  county: string;
  owner_id: string;
  organization_id: string;
  status: PropertyStatus;
  thumbnail_url: string;
  property_type: WirePropertyType;
  rooms?: number;
  bathrooms?: number;
  max_guests?: number;
  floor_area?: number;
}

export function toPropertyResponse(property: Property): PropertyResponse {
  return {
    id: property.id,
    name: property.name,
    address: property.address,
    city: property.city,
    county: property.county,
    owner_id: property.owner_id,
    organization_id: property.organization_id,
    status: property.status,
    thumbnail_url: property.thumbnailUrl,
    property_type: toWirePropertyType(property.propertyType),
    rooms: property.rooms ?? undefined,
    bathrooms: property.bathrooms ?? undefined,
    max_guests: property.maxGuests ?? undefined,
    floor_area: property.floorArea ?? undefined,
  };
}
