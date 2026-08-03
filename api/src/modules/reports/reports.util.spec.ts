import { BadRequestException } from "@nestjs/common";
import {
  computeOccupancySeries,
  computeRevenueSeries,
  enumerateDays,
  resolveDateRange,
} from "./reports.util";

describe("enumerateDays", () => {
  it("returns an inclusive list of YYYY-MM-DD strings", () => {
    const from = new Date(Date.UTC(2026, 6, 1));
    const to = new Date(Date.UTC(2026, 6, 5));
    expect(enumerateDays(from, to)).toEqual([
      "2026-07-01",
      "2026-07-02",
      "2026-07-03",
      "2026-07-04",
      "2026-07-05",
    ]);
  });

  it("returns a single day when from equals to", () => {
    const day = new Date(Date.UTC(2026, 6, 1));
    expect(enumerateDays(day, day)).toEqual(["2026-07-01"]);
  });
});

describe("resolveDateRange", () => {
  it("defaults to a trailing 30-day window ending today when from/to are omitted", () => {
    const now = new Date("2026-07-09T12:00:00.000Z");
    const { from, to } = resolveDateRange(undefined, undefined, now);
    expect(to.toISOString().slice(0, 10)).toBe("2026-07-09");
    expect(from.toISOString().slice(0, 10)).toBe("2026-06-10");
  });

  it("uses explicit from/to when both are provided", () => {
    const { from, to } = resolveDateRange("2026-07-01", "2026-07-05");
    expect(from.toISOString().slice(0, 10)).toBe("2026-07-01");
    expect(to.toISOString().slice(0, 10)).toBe("2026-07-05");
  });

  it("accepts full ISO timestamps by taking the date part", () => {
    const { from, to } = resolveDateRange(
      "2026-07-01T08:30:00.000Z",
      "2026-07-05T23:59:59.000Z",
    );
    expect(from.toISOString().slice(0, 10)).toBe("2026-07-01");
    expect(to.toISOString().slice(0, 10)).toBe("2026-07-05");
  });

  it("throws when from is after to", () => {
    expect(() => resolveDateRange("2026-07-10", "2026-07-01")).toThrow(BadRequestException);
  });

  it("throws when the span exceeds 366 days", () => {
    expect(() => resolveDateRange("2020-01-01", "2026-01-01")).toThrow(BadRequestException);
  });
});

describe("computeRevenueSeries", () => {
  const days = ["2026-07-01", "2026-07-02", "2026-07-03", "2026-07-04", "2026-07-05"];

  it("zero-fills days with no bookings and sums totalAmount on the checkIn day", () => {
    const bookings = [
      { checkIn: new Date("2026-07-01T00:00:00.000Z"), totalAmount: 900 },
      { checkIn: new Date("2026-07-03T00:00:00.000Z"), totalAmount: 600 },
      { checkIn: new Date("2026-07-04T00:00:00.000Z"), totalAmount: 300 },
    ];

    expect(computeRevenueSeries(bookings, days)).toEqual([
      { date: "2026-07-01", value: 900 },
      { date: "2026-07-02", value: 0 },
      { date: "2026-07-03", value: 600 },
      { date: "2026-07-04", value: 300 },
      { date: "2026-07-05", value: 0 },
    ]);
  });

  it("sums multiple bookings that check in on the same day", () => {
    const bookings = [
      { checkIn: new Date("2026-07-01T00:00:00.000Z"), totalAmount: 100 },
      { checkIn: new Date("2026-07-01T00:00:00.000Z"), totalAmount: 250 },
    ];
    expect(computeRevenueSeries(bookings, ["2026-07-01"])).toEqual([
      { date: "2026-07-01", value: 350 },
    ]);
  });

  it("returns all zeros for an empty booking list", () => {
    expect(computeRevenueSeries([], days)).toEqual(
      days.map((date) => ({ date, value: 0 })),
    );
  });
});

describe("computeOccupancySeries", () => {
  const days = ["2026-07-01", "2026-07-02", "2026-07-03", "2026-07-04", "2026-07-05"];

  it("computes nightly occupancy percentage across overlapping bookings (fixed dataset)", () => {
    const bookings = [
      {
        propertyId: "propA",
        checkIn: new Date("2026-07-01T00:00:00.000Z"),
        checkOut: new Date("2026-07-03T00:00:00.000Z"),
      },
      {
        propertyId: "propB",
        checkIn: new Date("2026-07-03T00:00:00.000Z"),
        checkOut: new Date("2026-07-05T00:00:00.000Z"),
      },
      {
        propertyId: "propA",
        checkIn: new Date("2026-07-04T00:00:00.000Z"),
        checkOut: new Date("2026-07-06T00:00:00.000Z"),
      },
    ];

    expect(computeOccupancySeries(bookings, days, 2)).toEqual([
      { date: "2026-07-01", value: 50 },
      { date: "2026-07-02", value: 50 },
      { date: "2026-07-03", value: 50 },
      { date: "2026-07-04", value: 100 },
      { date: "2026-07-05", value: 50 },
    ]);
  });

  it("does not count the checkout day itself as occupied", () => {
    const bookings = [
      {
        propertyId: "propA",
        checkIn: new Date("2026-07-01T00:00:00.000Z"),
        checkOut: new Date("2026-07-02T00:00:00.000Z"),
      },
    ];
    expect(computeOccupancySeries(bookings, ["2026-07-02"], 1)).toEqual([
      { date: "2026-07-02", value: 0 },
    ]);
  });

  it("returns all zeros when there are no properties in scope", () => {
    expect(computeOccupancySeries([], days, 0)).toEqual(
      days.map((date) => ({ date, value: 0 })),
    );
  });
});
