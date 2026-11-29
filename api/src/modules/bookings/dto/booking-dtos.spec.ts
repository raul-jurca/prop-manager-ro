import { ValidationPipe } from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { BookingCalendarQueryDto } from "./booking-calendar-query.dto";
import { BookingsQueryDto } from "./bookings-query.dto";
import { CancelBookingDto } from "./cancel-booking.dto";
import { CreateBookingDto } from "./create-booking.dto";
import { UpdateBookingDto } from "./update-booking.dto";

async function errorFields<T extends object>(cls: new () => T, plain: object): Promise<string[]> {
  const errors = await validate(plainToInstance(cls, plain));
  return errors.map((e) => e.property);
}

const valid = {
  propertyId: "p1",
  guestName: "  Ana Pop  ",
  checkIn: "2026-07-01",
  checkOut: "2026-07-04",
  totalAmount: 900,
};

describe("CreateBookingDto", () => {
  it("accepts a minimal valid body and trims the guest name", async () => {
    const dto = plainToInstance(CreateBookingDto, valid);
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.guestName).toBe("Ana Pop");
  });

  it("accepts every optional field", async () => {
    expect(
      await errorFields(CreateBookingDto, {
        ...valid,
        listingId: "l1",
        guestEmail: "ana@x.ro",
        currency: "EUR",
        source: "Airbnb",
        externalRef: "HM1",
      }),
    ).toEqual([]);
  });

  it("rejects non date-only or impossible dates", async () => {
    expect(
      await errorFields(CreateBookingDto, { ...valid, checkIn: "2026-07-01T00:00:00Z" }),
    ).toEqual(["checkIn"]);
    expect(await errorFields(CreateBookingDto, { ...valid, checkOut: "2026-02-30" })).toEqual([
      "checkOut",
    ]);
  });

  it("requires checkOut after checkIn and at most 365 nights", async () => {
    expect(await errorFields(CreateBookingDto, { ...valid, checkOut: "2026-07-01" })).toEqual([
      "checkOut",
    ]);
    expect(await errorFields(CreateBookingDto, { ...valid, checkOut: "2027-07-02" })).toEqual([
      "checkOut",
    ]);
    expect(await errorFields(CreateBookingDto, { ...valid, checkOut: "2027-07-01" })).toEqual([]);
  });

  it("rejects a blank name, negative or fractional amount, bad currency / source / email", async () => {
    expect(
      await errorFields(CreateBookingDto, {
        ...valid,
        guestName: "   ",
        totalAmount: 1.5,
        currency: "ron",
        source: "Trivago",
        guestEmail: "nope",
      }),
    ).toEqual(["guestName", "guestEmail", "totalAmount", "currency", "source"]);
    expect(await errorFields(CreateBookingDto, { ...valid, totalAmount: -1 })).toEqual([
      "totalAmount",
    ]);
  });

  it("rejects unknown fields under the global pipe options", async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    await expect(
      pipe.transform(
        { ...valid, status: "CANCELLED" },
        { type: "body", metatype: CreateBookingDto },
      ),
    ).rejects.toThrow();
  });
});

describe("UpdateBookingDto", () => {
  it("accepts an empty body and a partial stay", async () => {
    expect(await errorFields(UpdateBookingDto, {})).toEqual([]);
    expect(await errorFields(UpdateBookingDto, { checkOut: "2026-07-10" })).toEqual([]);
  });

  it("accepts null for the nullable columns", async () => {
    expect(
      await errorFields(UpdateBookingDto, {
        listingId: null,
        guestEmail: null,
        source: null,
        externalRef: null,
      }),
    ).toEqual([]);
  });

  it("rejects null for required columns and a reversed stay", async () => {
    expect(
      await errorFields(UpdateBookingDto, {
        guestName: null,
        totalAmount: null,
        checkIn: "2026-07-05",
        checkOut: "2026-07-01",
      }),
    ).toEqual(["guestName", "checkOut", "totalAmount"]);
  });

  it("does not accept status / propertyId", async () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    });
    for (const body of [{ status: "CANCELLED" }, { propertyId: "p2" }]) {
      await expect(
        pipe.transform(body, { type: "body", metatype: UpdateBookingDto }),
      ).rejects.toThrow();
    }
  });
});

describe("CancelBookingDto", () => {
  it("accepts an optional reason up to 500 characters", async () => {
    expect(await errorFields(CancelBookingDto, {})).toEqual([]);
    expect(await errorFields(CancelBookingDto, { reason: "x".repeat(500) })).toEqual([]);
    expect(await errorFields(CancelBookingDto, { reason: "x".repeat(501) })).toEqual(["reason"]);
  });
});

describe("BookingsQueryDto", () => {
  it("accepts the filters and inherits pagination", async () => {
    const dto = plainToInstance(BookingsQueryDto, {
      organizationId: "org1",
      propertyId: "p1",
      listingId: "l1",
      from: "2026-07-01",
      to: "2026-07-31T00:00:00.000Z",
      status: "CONFIRMED",
      page: "2",
      limit: "5",
    });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.skip).toBe(5);
  });

  it("rejects an unknown status and a malformed date", async () => {
    expect(await errorFields(BookingsQueryDto, { status: "PENDING", from: "July" })).toEqual([
      "from",
      "status",
    ]);
  });
});

describe("BookingCalendarQueryDto", () => {
  it("requires from and to", async () => {
    expect(await errorFields(BookingCalendarQueryDto, { to: "2026-07-31" })).toEqual(["from"]);
    expect(
      await errorFields(BookingCalendarQueryDto, { from: "2026-07-01", to: "2026-07-31" }),
    ).toEqual([]);
  });
});
