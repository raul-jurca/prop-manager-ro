import { toBookingResponse, toCalendarBlockResponse, BookingWithProperty } from "./booking.mapper";

function booking(overrides: Partial<BookingWithProperty> = {}): BookingWithProperty {
  return {
    id: "b1",
    organization_id: "org1",
    property_id: "p1",
    listing_id: null,
    guestName: "Ana Pop",
    guestEmail: null,
    checkIn: new Date("2026-07-01T00:00:00.000Z"),
    checkOut: new Date("2026-07-04T00:00:00.000Z"),
    totalAmount: 900,
    currency: "RON",
    source: null,
    externalRef: null,
    status: "CONFIRMED",
    cancelledAt: null,
    cancelReason: null,
    created_at: new Date("2026-06-01T10:00:00.000Z"),
    updated_at: new Date("2026-06-02T10:00:00.000Z"),
    property: { name: "Apartament Centru" },
    ...overrides,
  };
}

describe("toBookingResponse", () => {
  it("maps to the snake_case wire shape with date-only stay and nights", () => {
    expect(toBookingResponse(booking())).toEqual({
      id: "b1",
      organization_id: "org1",
      property_id: "p1",
      property_name: "Apartament Centru",
      listing_id: null,
      guest_name: "Ana Pop",
      guest_email: null,
      check_in: "2026-07-01",
      check_out: "2026-07-04",
      nights: 3,
      total_amount: 900,
      currency: "RON",
      source: null,
      external_ref: null,
      status: "CONFIRMED",
      cancelled_at: null,
      cancel_reason: null,
      created_at: "2026-06-01T10:00:00.000Z",
      updated_at: "2026-06-02T10:00:00.000Z",
    });
  });

  it("carries the optional fields and the cancellation", () => {
    const result = toBookingResponse(
      booking({
        listing_id: "l1",
        guestEmail: "ana@x.ro",
        source: "Airbnb",
        externalRef: "HM123",
        status: "CANCELLED",
        cancelledAt: new Date("2026-06-20T08:00:00.000Z"),
        cancelReason: "Guest request",
      }),
    );
    expect(result).toMatchObject({
      listing_id: "l1",
      guest_email: "ana@x.ro",
      source: "Airbnb",
      external_ref: "HM123",
      status: "CANCELLED",
      cancelled_at: "2026-06-20T08:00:00.000Z",
      cancel_reason: "Guest request",
    });
  });
});

describe("toCalendarBlockResponse", () => {
  it("maps a block with inclusive date-only bounds and its listing", () => {
    expect(
      toCalendarBlockResponse({
        id: "blk1",
        organization_id: "org1",
        listing_id: "l1",
        startDate: new Date("2026-07-12T00:00:00.000Z"),
        endDate: new Date("2026-07-13T00:00:00.000Z"),
        reason: null,
        created_at: new Date(),
        updated_at: new Date(),
        listing: { title: "Studio", property_id: "p1" },
      }),
    ).toEqual({
      id: "blk1",
      listing_id: "l1",
      listing_title: "Studio",
      property_id: "p1",
      start_date: "2026-07-12",
      end_date: "2026-07-13",
      reason: null,
    });
  });
});
