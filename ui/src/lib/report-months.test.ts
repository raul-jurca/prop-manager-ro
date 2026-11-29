import { describe, expect, it } from "vitest";
import {
  aggregateMonthly,
  lastMonthsRange,
  monthOverMonthPct,
  transactionRow,
} from "@/lib/report-months";
import type { Booking } from "@/types/booking.types";

describe("report-months", () => {
  it("lastMonthsRange starts on the first day n-1 months back and ends today", () => {
    expect(lastMonthsRange(6, new Date(2026, 10, 29))).toEqual({
      from: "2026-06-01",
      to: "2026-11-29",
    });
    expect(lastMonthsRange(3, new Date(2026, 1, 10))).toEqual({
      from: "2025-12-01",
      to: "2026-02-10",
    });
    expect(lastMonthsRange(1, new Date(2026, 1, 10))).toEqual({
      from: "2026-02-01",
      to: "2026-02-10",
    });
  });

  it("aggregateMonthly sums or averages per calendar month, oldest first", () => {
    const series = [
      { date: "2025-12-30", value: 10 },
      { date: "2025-12-31", value: 21 },
      { date: "2026-01-01", value: 5 },
      { date: "2026-01-02", value: 6 },
    ];
    expect(aggregateMonthly(series, "sum")).toEqual([
      { monthKey: "dec", year: 2025, value: 31 },
      { monthKey: "jan", year: 2026, value: 11 },
    ]);
    expect(aggregateMonthly(series, "mean")).toEqual([
      { monthKey: "dec", year: 2025, value: 16 },
      { monthKey: "jan", year: 2026, value: 6 },
    ]);
    expect(aggregateMonthly([], "sum")).toEqual([]);
  });

  it("monthOverMonthPct is null when the previous month is 0", () => {
    expect(monthOverMonthPct(118, 100)).toBe(18);
    expect(monthOverMonthPct(50, 200)).toBe(-75);
    expect(monthOverMonthPct(10, 0)).toBeNull();
  });

  it("transactionRow derives type and status", () => {
    const b = { status: "CONFIRMED", check_out: "2026-11-10" } as Booking;
    expect(transactionRow(b, "2026-11-10")).toEqual({ type: "booking", status: "paid" });
    expect(transactionRow(b, "2026-11-09")).toEqual({ type: "booking", status: "pending" });
    expect(transactionRow({ ...b, status: "CANCELLED" }, "2026-11-09")).toEqual({
      type: "cancellation",
      status: "refunded",
    });
  });
});
