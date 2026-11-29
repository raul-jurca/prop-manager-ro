import { BadRequestException } from "@nestjs/common";

/**
 * Date-only helpers shared by reports and bookings. A "date-only" value is a calendar day,
 * stored as UTC midnight and sent on the wire as "YYYY-MM-DD".
 */
export const DAY_MS = 24 * 60 * 60 * 1000;

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Normalizes a "YYYY-MM-DD" string, or any other date string `Date` parses (e.g. an ISO
 * timestamp with an offset), to UTC midnight of its UTC calendar day. An unparseable value
 * gives an Invalid Date — use `parseDateParam` for request input.
 */
export function parseDateOnly(value: string): Date {
  if (DATE_ONLY_PATTERN.test(value)) {
    const [year, month, day] = value.split("-").map(Number);
    return new Date(Date.UTC(year, month - 1, day));
  }
  const parsed = new Date(value);
  return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate()));
}

/** True for a strict "YYYY-MM-DD" string naming a real calendar day (no 2026-02-30). */
export function isDateOnly(value: unknown): value is string {
  return (
    typeof value === "string" &&
    DATE_ONLY_PATTERN.test(value) &&
    toDateKey(parseDateOnly(value)) === value
  );
}

/**
 * `parseDateOnly` for a query/body field: 400 VALIDATION_ERROR when the value is not a real
 * date (`@IsDateString` also lets through forms like "20260701" or "2026-W05", and
 * "2026-02-30" would otherwise roll over to March).
 */
export function parseDateParam(value: string, field: string): Date {
  const date = parseDateOnly(value);
  const invalid = DATE_ONLY_PATTERN.test(value) ? !isDateOnly(value) : Number.isNaN(date.getTime());
  if (invalid) {
    throw new BadRequestException({
      code: "VALIDATION_ERROR",
      message: `\`${field}\` is not a valid date.`,
      errors: [{ field, message: "must be a valid date (YYYY-MM-DD)" }],
    });
  }
  return date;
}

/** "YYYY-MM-DD" of a Date's UTC calendar day. */
export function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

/** Whole days from `from` to `to` (both UTC midnight); negative when `to` is earlier. */
export function daysBetween(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / DAY_MS);
}

/**
 * Validates an inclusive [from, to] day range: from ≤ to and at most `maxDays` days.
 * Throws 400 VALIDATION_ERROR otherwise.
 */
export function assertDateRange(from: Date, to: Date, maxDays: number): void {
  if (from.getTime() > to.getTime()) {
    throw new BadRequestException({
      code: "VALIDATION_ERROR",
      message: "`from` must be on or before `to`.",
      errors: [{ field: "from", message: "must not be after `to`" }],
    });
  }
  if (daysBetween(from, to) + 1 > maxDays) {
    throw new BadRequestException({
      code: "VALIDATION_ERROR",
      message: `Date range must not exceed ${maxDays} days.`,
      errors: [{ field: "to", message: `range too large (max ${maxDays} days)` }],
    });
  }
}
