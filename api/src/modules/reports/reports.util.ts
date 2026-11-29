import {
  DAY_MS,
  addDays,
  assertDateRange,
  parseDateOnly,
  parseDateParam,
  toDateKey,
} from "../../common/utils/date-only";

/** Longest report window, in days (inclusive). */
const MAX_RANGE_DAYS = 366;
const DEFAULT_WINDOW_DAYS = 30;

export interface ReportSeriesPoint {
  date: string;
  value: number;
}

export interface BookingRevenueInput {
  checkIn: Date;
  totalAmount: number;
}

export interface BookingOccupancyInput {
  propertyId: string;
  checkIn: Date;
  checkOut: Date;
}

/**
 * Resolves the [from, to] window for a report request.
 * Defaults to a trailing 30-day window ending "now" when both are omitted
 * (the current frontend does not send from/to — see plan's Resolved Ambiguities #3).
 * Throws 400 VALIDATION_ERROR if from > to or the span exceeds 366 days.
 */
export function resolveDateRange(
  from: string | undefined,
  to: string | undefined,
  now: Date = new Date(),
): { from: Date; to: Date } {
  const toDate = to ? parseDateParam(to, "to") : parseDateOnly(now.toISOString());
  const fromDate = from
    ? parseDateParam(from, "from")
    : addDays(toDate, -(DEFAULT_WINDOW_DAYS - 1));
  assertDateRange(fromDate, toDate, MAX_RANGE_DAYS);
  return { from: fromDate, to: toDate };
}

/** Inclusive list of "YYYY-MM-DD" strings from `from` to `to`. */
export function enumerateDays(from: Date, to: Date): string[] {
  const days: string[] = [];
  for (let t = from.getTime(); t <= to.getTime(); t += DAY_MS) {
    days.push(toDateKey(new Date(t)));
  }
  return days;
}

/** Zero-filled daily revenue, attributing each booking's totalAmount to its checkIn day. */
export function computeRevenueSeries(
  bookings: BookingRevenueInput[],
  days: string[],
): ReportSeriesPoint[] {
  const totals = new Map<string, number>();
  for (const day of days) {
    totals.set(day, 0);
  }
  for (const booking of bookings) {
    const key = toDateKey(booking.checkIn);
    if (totals.has(key)) {
      totals.set(key, (totals.get(key) ?? 0) + booking.totalAmount);
    }
  }
  return days.map((date) => ({ date, value: totals.get(date) ?? 0 }));
}

/**
 * Zero-filled daily occupancy percentage. A property is "occupied" on day D
 * when some booking has checkIn <= D < checkOut (checkout day is not a night).
 */
export function computeOccupancySeries(
  bookings: BookingOccupancyInput[],
  days: string[],
  availableProperties: number,
): ReportSeriesPoint[] {
  return days.map((date) => {
    if (availableProperties <= 0) {
      return { date, value: 0 };
    }
    const dayStart = parseDateOnly(date).getTime();
    const occupied = new Set<string>();
    for (const booking of bookings) {
      if (booking.checkIn.getTime() <= dayStart && booking.checkOut.getTime() > dayStart) {
        occupied.add(booking.propertyId);
      }
    }
    const value = Math.round((occupied.size / availableProperties) * 100);
    return { date, value };
  });
}
