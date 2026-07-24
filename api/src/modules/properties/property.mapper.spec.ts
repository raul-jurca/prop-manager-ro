import { Property, PropertyStatus, PropertyType } from "@prisma/client";
import { toDbPropertyType, toPropertyResponse, toWirePropertyType } from "./property.mapper";

function dbProperty(overrides: Partial<Property> = {}): Property {
  return {
    id: "prop-1",
    organization_id: "org-1",
    owner_id: "user-1",
    name: "Vila Oana",
    address: "Str. Exemplu 1",
    city: "Brasov",
    county: "Brasov",
    status: "ACTIVE" as PropertyStatus,
    thumbnailUrl: "https://cdn.example/1.jpg",
    propertyType: "Vila" as PropertyType,
    rooms: 4,
    bathrooms: 2,
    maxGuests: 8,
    floorArea: 150,
    created_at: new Date("2026-01-01T00:00:00.000Z"),
    updated_at: new Date("2026-01-01T00:00:00.000Z"),
    ...overrides,
  };
}

describe("property.mapper", () => {
  it("maps DB PropertyType to the frontend's diacritic literals", () => {
    expect(toWirePropertyType("Apartament")).toBe("Apartament");
    expect(toWirePropertyType("Vila")).toBe("Vilă");
    expect(toWirePropertyType("Camera")).toBe("Cameră");
  });

  it("maps the frontend's diacritic literals back to the DB PropertyType", () => {
    expect(toDbPropertyType("Apartament")).toBe("Apartament");
    expect(toDbPropertyType("Vilă")).toBe("Vila");
    expect(toDbPropertyType("Cameră")).toBe("Camera");
  });

  it("renames camelCase DB fields to the frontend's snake_case wire shape", () => {
    const wire = toPropertyResponse(dbProperty());
    expect(wire).toEqual({
      id: "prop-1",
      name: "Vila Oana",
      address: "Str. Exemplu 1",
      city: "Brasov",
      county: "Brasov",
      owner_id: "user-1",
      organization_id: "org-1",
      status: "ACTIVE",
      thumbnail_url: "https://cdn.example/1.jpg",
      property_type: "Vilă",
      rooms: 4,
      bathrooms: 2,
      max_guests: 8,
      floor_area: 150,
    });
  });

  it("omits optional numeric fields instead of returning null", () => {
    const wire = toPropertyResponse(
      dbProperty({ rooms: null, bathrooms: null, maxGuests: null, floorArea: null }),
    );
    expect(wire.rooms).toBeUndefined();
    expect(wire.bathrooms).toBeUndefined();
    expect(wire.max_guests).toBeUndefined();
    expect(wire.floor_area).toBeUndefined();
  });
});
