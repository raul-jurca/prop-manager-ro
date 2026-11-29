import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validateSync, ValidationError } from "class-validator";
import { CreateListingDto } from "./create-listing.dto";
import { UpdateListingDto } from "./update-listing.dto";
import { TransitionListingDto } from "./transition-listing.dto";

function collect(e: ValidationError): string[] {
  return [...Object.keys(e.constraints ?? {}), ...(e.children ?? []).flatMap(collect)];
}

function errs<T extends object>(cls: new () => T, payload: unknown): string[] {
  const dto = plainToInstance(cls, payload);
  return validateSync(dto as object, { whitelist: true, forbidNonWhitelisted: true }).flatMap(
    collect,
  );
}

describe("CreateListingDto", () => {
  it("accepts a minimal valid payload", () => {
    expect(
      errs(CreateListingDto, {
        title: "Cozy studio",
        property_id: "prop_1",
        assigned_agent_id: "user_agent",
        ota_platforms: ["Booking", "Airbnb"],
      }),
    ).toEqual([]);
  });

  it("rejects a missing title", () => {
    expect(
      errs(CreateListingDto, { property_id: "p", assigned_agent_id: "a" }).length,
    ).toBeGreaterThan(0);
  });

  it("rejects an unknown ota platform", () => {
    expect(
      errs(CreateListingDto, {
        title: "t",
        property_id: "p",
        assigned_agent_id: "a",
        ota_platforms: ["Nope"],
      }).length,
    ).toBeGreaterThan(0);
  });
});

describe("UpdateListingDto", () => {
  it("accepts a nested content patch", () => {
    expect(
      errs(UpdateListingDto, {
        title: "New title",
        description: "d".repeat(210),
        ota_platforms: ["VRBO"],
        houseRules: "No parties.",
        defaultAvailability: "available",
        checkinInfo: "Lockbox by the door.",
        checkinDays: ["mon", "fri"],
        amenities: ["WiFi", "AC", "Parking"],
        pricing: { minPrice: 100, defaultPrice: 200, cleaningFee: 80, cityTax: 5 },
        calendarBlocks: [{ startDate: "2026-07-15", endDate: "2026-07-20", reason: "Owner stay" }],
      }),
    ).toEqual([]);
  });

  it("REJECTS a status field (must use /transition)", () => {
    expect(errs(UpdateListingDto, { status: "LIVE" })).toContain("whitelistValidation");
  });

  it("rejects a malformed pricing object", () => {
    expect(errs(UpdateListingDto, { pricing: { minPrice: "cheap" } }).length).toBeGreaterThan(0);
  });
});

describe("TransitionListingDto", () => {
  it("accepts a status + optional reason", () => {
    expect(errs(TransitionListingDto, { status: "READY_FOR_APPROVAL" })).toEqual([]);
    expect(
      errs(TransitionListingDto, { status: "RETURNED_TO_AGENT", reason: "x".repeat(25) }),
    ).toEqual([]);
  });

  it("rejects an invalid status", () => {
    expect(errs(TransitionListingDto, { status: "NOPE" }).length).toBeGreaterThan(0);
  });
});
