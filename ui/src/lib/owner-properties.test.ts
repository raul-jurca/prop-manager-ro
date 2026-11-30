import { describe, expect, it } from "vitest";
import { ownerPropertyStats } from "@/lib/owner-properties";
import type { Booking } from "@/types/booking.types";

function booking(over: Partial<Booking>): Booking {
  return {
    id: "b",
    organization_id: "o",
    property_id: "p1",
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

describe("ownerPropertyStats", () => {
  // November 2026 has 30 days.
  const bookings = [
    booking({ id: "a", property_id: "p1" }), // 4 nights, 100 / night
    booking({
      id: "b",
      property_id: "p1",
      check_in: "2026-11-28",
      check_out: "2026-12-03", // 3 of its 5 nights fall in November
      nights: 5,
      total_amount: 1000,
    }),
    booking({
      id: "c",
      property_id: "p2",
      check_in: "2026-11-10",
      check_out: "2026-11-25",
      nights: 15,
      total_amount: 1500,
    }),
  ];

  it("computes each property's month like /owner/calendar (occupancyPct, estimated revenue)", () => {
    const stats = ownerPropertyStats(bookings, ["p1", "p2"], 2026, 10);
    expect(stats.get("p1")).toEqual({ occupancy: 23, revenue: 1000 }); // 7 / 30 nights; 400 + 3 × 200
    expect(stats.get("p2")).toEqual({ occupancy: 50, revenue: 1500 }); // 15 / 30 nights
  });

  it("gives zeros to a property without bookings and ignores other properties", () => {
    const stats = ownerPropertyStats(bookings, ["p3"], 2026, 10);
    expect([...stats.keys()]).toEqual(["p3"]);
    expect(stats.get("p3")).toEqual({ occupancy: 0, revenue: 0 });
  });
});
