import { describe, expect, it } from "vitest";
import {
  blockOnDay,
  bookingOnDay,
  groupByProperty,
  guestShort,
  isBlockedDay,
  monthRange,
  monthStats,
  newestFirst,
  occupancyPct,
  toYmd,
} from "@/lib/booking-calendar";
import type { Booking, CalendarBlock } from "@/types/booking.types";

function booking(over: Partial<Booking>): Booking {
  return {
    id: "b",
    organization_id: "o",
    property_id: "p",
    property_name: "P",
    listing_id: null,
    guest_name: "G",
    guest_email: null,
    check_in: "2026-11-02",
    check_out: "2026-11-06",
    nights: 4,
    total_amount: 400,
    currency: "RON",
    source: null,
    external_ref: null,
    status: "CONFIRMED",
    cancelled_at: null,
    cancel_reason: null,
    created_at: "",
    updated_at: "",
    ...over,
  };
}

const block: CalendarBlock = {
  id: "k",
  listing_id: "l",
  listing_title: "L",
  property_id: "p",
  start_date: "2026-11-12",
  end_date: "2026-11-13",
  reason: "Maintenance",
};

describe("booking-calendar", () => {
  it("toYmd uses the local calendar day", () => {
    expect(toYmd(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });

  it("monthRange spans the first to the last day", () => {
    expect(monthRange(2026, 1)).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthRange(2026, 11)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });

  it("bookingOnDay treats check-out as exclusive and ignores cancelled stays", () => {
    const b = booking({});
    expect(bookingOnDay([b], "2026-11-02")).toBe(b);
    expect(bookingOnDay([b], "2026-11-05")).toBe(b);
    expect(bookingOnDay([b], "2026-11-06")).toBeUndefined();
    expect(bookingOnDay([booking({ status: "CANCELLED" })], "2026-11-03")).toBeUndefined();
  });

  it("blocks are inclusive of the end date", () => {
    expect(isBlockedDay([block], "2026-11-11")).toBe(false);
    expect(isBlockedDay([block], "2026-11-12")).toBe(true);
    expect(blockOnDay([block], "2026-11-13")).toBe(block);
    expect(isBlockedDay([block], "2026-11-14")).toBe(false);
  });

  it("monthStats counts booked nights in the month and their per-night share", () => {
    const stays = [
      booking({}), // Nov 2–5 → 4 nights × 100
      // Oct 30 → Nov 2: only Nov 1 is in November → 1 × 50
      booking({
        id: "b2",
        check_in: "2026-10-30",
        check_out: "2026-11-02",
        nights: 3,
        total_amount: 150,
      }),
      booking({
        id: "b3",
        check_in: "2026-11-20",
        check_out: "2026-11-22",
        nights: 2,
        total_amount: 999,
        status: "CANCELLED",
      }),
    ];
    expect(monthStats(stays, 2026, 10)).toEqual({
      bookedDays: 5,
      availableDays: 25,
      estimatedRevenue: 450,
    });
    expect(occupancyPct(stays, 2026, 10)).toBe(17);
    expect(occupancyPct([], 2026, 10)).toBe(0);
  });

  it("guestShort abbreviates names", () => {
    expect(guestShort("Mihai Ionescu")).toBe("M. Ionescu");
    expect(guestShort("Familia Popescu")).toBe("Familia Pop.");
    expect(guestShort("Familia Ene")).toBe("Familia Ene");
    expect(guestShort("Ana Maria Dobre")).toBe("A. Dobre");
    expect(guestShort("  Cher ")).toBe("Cher");
    expect(guestShort("")).toBe("");
  });

  it("newestFirst sorts by check-in then creation, descending, without mutating", () => {
    const rows = [
      { id: "a", check_in: "2026-10-01", created_at: "2026-09-01T00:00:00.000Z" },
      { id: "b", check_in: "2026-11-01", created_at: "2026-09-01T00:00:00.000Z" },
      { id: "c", check_in: "2026-10-01", created_at: "2026-09-02T00:00:00.000Z" },
    ] as Booking[];
    expect(newestFirst(rows).map((b) => b.id)).toEqual(["b", "c", "a"]);
    expect(rows.map((b) => b.id)).toEqual(["a", "b", "c"]);
  });

  it("groupByProperty groups rows by property_id, keeping their order", () => {
    const rows = [
      booking({ id: "a", property_id: "p1" }),
      booking({ id: "b", property_id: "p2" }),
      booking({ id: "c", property_id: "p1" }),
    ];
    const grouped = groupByProperty(rows);
    expect(grouped.get("p1")?.map((b) => b.id)).toEqual(["a", "c"]);
    expect(grouped.get("p2")?.map((b) => b.id)).toEqual(["b"]);
    expect(grouped.get("p3")).toBeUndefined();
  });
});
