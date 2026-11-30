// Pure helpers for the booking calendar (`/owner/calendar`). Dates are date-only "YYYY-MM-DD"
// strings, compared lexically; booking `check_out` is exclusive, block `end_date` inclusive.
import { localDateKey } from "@/lib/dashboard-rows";
import type { Booking, CalendarBlock } from "@/types/booking.types";

/** The local calendar day of `date` as "YYYY-MM-DD". */
export function toYmd(date: Date): string {
  return localDateKey(date);
}

/** First and last day of a month (`month` 0-based, like `Date`). */
export function monthRange(year: number, month: number): { from: string; to: string } {
  return { from: toYmd(new Date(year, month, 1)), to: toYmd(new Date(year, month + 1, 0)) };
}

/** Rows grouped by `property_id` (a calendar read covers every property in scope). */
export function groupByProperty<T extends { property_id: string }>(
  rows: readonly T[],
): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const row of rows) {
    const list = map.get(row.property_id);
    if (list) list.push(row);
    else map.set(row.property_id, [row]);
  }
  return map;
}

/** The confirmed booking occupying the night of `ymd` (`check_in ≤ ymd < check_out`). */
export function bookingOnDay(bookings: Booking[], ymd: string): Booking | undefined {
  return bookings.find((b) => b.status === "CONFIRMED" && b.check_in <= ymd && ymd < b.check_out);
}

/** The calendar block covering `ymd` (`start_date ≤ ymd ≤ end_date`). */
export function blockOnDay(blocks: CalendarBlock[], ymd: string): CalendarBlock | undefined {
  return blocks.find((b) => b.start_date <= ymd && ymd <= b.end_date);
}

export function isBlockedDay(blocks: CalendarBlock[], ymd: string): boolean {
  return blockOnDay(blocks, ymd) !== undefined;
}

export interface MonthStats {
  bookedDays: number;
  availableDays: number;
  /** Sum of the per-night share (`total_amount / nights`) of every booked night, rounded. */
  estimatedRevenue: number;
}

/** `bookings` of **one** property (filter by `property_id` first: a day counts once). */
export function monthStats(bookings: Booking[], year: number, month: number): MonthStats {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  let bookedDays = 0;
  let revenue = 0;
  for (let day = 1; day <= daysInMonth; day++) {
    const booking = bookingOnDay(bookings, toYmd(new Date(year, month, day)));
    if (!booking) continue;
    bookedDays++;
    revenue += booking.total_amount / Math.max(1, booking.nights);
  }
  return {
    bookedDays,
    availableDays: daysInMonth - bookedDays,
    estimatedRevenue: Math.round(revenue),
  };
}

/** Booked nights of the month as a rounded percentage of its days (`bookings` of one property). */
export function occupancyPct(bookings: Booking[], year: number, month: number): number {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  return Math.round((monthStats(bookings, year, month).bookedDays / daysInMonth) * 100);
}

/** A copy sorted by `check_in` descending, then `created_at` descending (newest first). */
export function newestFirst(bookings: Booking[]): Booking[] {
  return [...bookings].sort(
    (a, b) => b.check_in.localeCompare(a.check_in) || b.created_at.localeCompare(a.created_at),
  );
}

const FAMILY_WORDS = new Set(["familia", "family"]);

/**
 * A short label for a calendar cell: "Mihai Ionescu" → "M. Ionescu",
 * "Familia Popescu" → "Familia Pop.", a single word stays as is.
 */
export function guestShort(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return words[0] ?? "";
  const [first, ...rest] = words;
  const last = rest[rest.length - 1];
  if (FAMILY_WORDS.has(first.toLowerCase())) {
    return last.length > 3 ? `${first} ${last.slice(0, 3)}.` : `${first} ${last}`;
  }
  return `${first[0]}. ${last}`;
}
