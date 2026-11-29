import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { CreateOrganizationDto } from "./create-organization.dto";

const validPayload = {
  name: "Test SRL",
  cui: "RO11112222",
  legalForm: "SRL",
  registrationNumber: "J1/1/2020",
  address: "Str. Exemplu 1",
  city: "Cluj-Napoca",
  county: "Cluj",
  contactEmail: "office@test.ro",
  contactPhone: "+40 700 000 000",
  website: "https://test.ro",
  subdomain: "testorg",
  plan: "Basic",
  billingEmail: "billing@test.ro",
  renewalDate: "2026-01-01",
};

describe("CreateOrganizationDto", () => {
  it("passes with only the required fields", async () => {
    const dto = plainToInstance(CreateOrganizationDto, validPayload);
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it("rejects an invalid contactEmail", async () => {
    const dto = plainToInstance(CreateOrganizationDto, {
      ...validPayload,
      contactEmail: "not-an-email",
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === "contactEmail")).toBe(true);
  });

  it("rejects an invalid plan enum value", async () => {
    const dto = plainToInstance(CreateOrganizationDto, { ...validPayload, plan: "Deluxe" });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === "plan")).toBe(true);
  });

  it("rejects a malformed renewalDate", async () => {
    const dto = plainToInstance(CreateOrganizationDto, {
      ...validPayload,
      renewalDate: "not-a-date",
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === "renewalDate")).toBe(true);
  });

  it("accepts an optional nested branding override with a valid hex color", async () => {
    const dto = plainToInstance(CreateOrganizationDto, {
      ...validPayload,
      branding: { primaryColor: "#000000", slug: "custom-slug" },
    });
    const errors = await validate(dto, { whitelist: true });
    expect(errors).toHaveLength(0);
  });

  it("rejects an invalid nested branding primaryColor", async () => {
    const dto = plainToInstance(CreateOrganizationDto, {
      ...validPayload,
      branding: { primaryColor: "not-a-color" },
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === "branding")).toBe(true);
  });

  it("accepts (and later ignores) the derived, wire-compatible extra fields", async () => {
    const dto = plainToInstance(CreateOrganizationDto, {
      ...validPayload,
      currentUserCount: 0,
      totalUsers: 0,
      totalOwners: 0,
      superUser: null,
    });
    const errors = await validate(dto, { whitelist: true });
    expect(errors).toHaveLength(0);
  });
});
