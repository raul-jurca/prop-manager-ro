// Pure helpers for `/owner/reports`: monthly aggregation of the daily report series and the
// derived transaction status of a booking. Dates are local-calendar date-only strings.
import { toYmd } from "@/lib/booking-calendar";
import type { Booking } from "@/types/booking.types";

export const MONTH_KEYS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
] as const;

export type MonthKey = (typeof MONTH_KEYS)[number];

/** First day of the month `n - 1` months before `today` → `today` (the last `n` calendar months). */
export function lastMonthsRange(n: number, today: Date): { from: string; to: string } {
  const first = new Date(today.getFullYear(), today.getMonth() - (n - 1), 1);
  return { from: toYmd(first), to: toYmd(today) };
}

export interface MonthlyPoint {
  monthKey: MonthKey;
  year: number;
  value: number;
}

/**
 * Daily `{ date: "YYYY-MM-DD", value }` points grouped per calendar month, oldest first:
 * `sum` adds the values (revenue), `mean` is their rounded average (occupancy %).
 */
export function aggregateMonthly(
  series: Array<{ date: string; value: number }>,
  mode: "sum" | "mean",
): MonthlyPoint[] {
  const groups = new Map<string, number[]>();
  for (const point of series) {
    const key = point.date.slice(0, 7);
    const values = groups.get(key);
    if (values) values.push(point.value);
    else groups.set(key, [point.value]);
  }
  return [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, values]) => {
      const sum = values.reduce((s, v) => s + v, 0);
      return {
        monthKey: MONTH_KEYS[Number(key.slice(5, 7)) - 1],
        year: Number(key.slice(0, 4)),
        value: mode === "sum" ? sum : Math.round(sum / values.length),
      };
    });
}

/** Rounded % change from `previous` to `current`; `null` when `previous` is 0 (not computable). */
export function monthOverMonthPct(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export type TransactionType = "booking" | "cancellation";
export type TransactionStatus = "paid" | "pending" | "refunded";

/** Cancelled → refunded cancellation; confirmed and checked out by `today` → paid; else pending. */
export function transactionRow(
  booking: Booking,
  today: string,
): { type: TransactionType; status: TransactionStatus } {
  if (booking.status === "CANCELLED") return { type: "cancellation", status: "refunded" };
  return { type: "booking", status: booking.check_out <= today ? "paid" : "pending" };
}
