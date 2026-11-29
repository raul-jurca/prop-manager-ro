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

export interface MonthRevenue {
  /** Revenue of `today`'s month (0 when the series has no point for it). */
  current: number;
  /** Rounded % change vs the same days of last month; `null` when last month had no revenue then. */
  changePct: number | null;
}

/**
 * Revenue of `today`'s month so far from the daily series, and its change against last month over
 * the same days (day 1 → today's day number, clamped to last month's length), so an early-month
 * figure is not compared with a whole month.
 */
export function monthRevenue(
  series: Array<{ date: string; value: number }>,
  today: Date,
): MonthRevenue {
  const year = today.getFullYear();
  const month = today.getMonth();
  const day = today.getDate();
  const between = (from: Date, to: Date) => {
    const a = toYmd(from);
    const b = toYmd(to);
    return series.reduce((sum, p) => (p.date >= a && p.date <= b ? sum + p.value : sum), 0);
  };
  const lastMonthDays = new Date(year, month, 0).getDate();
  const current = between(new Date(year, month, 1), today);
  const previous = between(
    new Date(year, month - 1, 1),
    new Date(year, month - 1, Math.min(day, lastMonthDays)),
  );
  return { current, changePct: monthOverMonthPct(current, previous) };
}

/** Sum of the daily points dated `from` (date-only) or later. */
export function sumFrom(series: Array<{ date: string; value: number }>, from: string): number {
  return series.reduce((sum, p) => (p.date >= from ? sum + p.value : sum), 0);
}

/** Chart rows for recharts: the translated short month name and the value. */
export function chartRows(
  months: MonthlyPoint[],
  label: (monthKey: MonthKey) => string,
): Array<{ month: string; value: number }> {
  return months.map((m) => ({ month: label(m.monthKey), value: m.value }));
}

/** A % change with its sign: `12` → `"+12"`, `-5` → `"-5"`, `0` → `"0"`. */
export function signedPct(value: number): string {
  return value > 0 ? `+${value}` : String(value);
}

/** Rounded mean `total_amount` of `bookings`; `0` when there are none. */
export function averageBookingValue(bookings: Booking[]): number {
  if (bookings.length === 0) return 0;
  return Math.round(bookings.reduce((sum, b) => sum + b.total_amount, 0) / bookings.length);
}
