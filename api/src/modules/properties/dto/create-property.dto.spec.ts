import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { CreatePropertyDto } from "./create-property.dto";

const VALID = {
  name: "Vila Oana",
  address: "Str. Exemplu 1",
  city: "Brasov",
  county: "Brasov",
  owner_id: "user-1",
  property_type: "Vilă",
  rooms: "3",
  bathrooms: "2",
  max_guests: "6",
  floor_area: "100",
};

describe("CreatePropertyDto", () => {
  it("passes with a valid payload and coerces numeric strings to numbers", async () => {
    const dto = plainToInstance(CreatePropertyDto, VALID);
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
    expect(dto.rooms).toBe(3);
  });

  it("accepts (but does not use) an organization_id field, since the frontend's payload includes it", async () => {
    const dto = plainToInstance(CreatePropertyDto, { ...VALID, organization_id: "org-1" });
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it("rejects a property_type outside the frontend's three-value union", async () => {
    const dto = plainToInstance(CreatePropertyDto, { ...VALID, property_type: "Casa" });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === "property_type")).toBe(true);
  });

  it("rejects a missing required field", async () => {
    const { name: _name, ...rest } = VALID;
    const dto = plainToInstance(CreatePropertyDto, rest);
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === "name")).toBe(true);
  });
});
