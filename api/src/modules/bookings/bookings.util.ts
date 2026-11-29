import { BadRequestException } from "@nestjs/common";
import { daysBetween } from "../../common/utils/date-only";

/** Longest stay a booking may cover, in nights. */
export const MAX_NIGHTS = 365;
/** Longest window `GET /bookings/calendar` serves, in days (inclusive), like reports. */
export const CALENDAR_MAX_DAYS = 366;

export { isDateOnly } from "../../common/utils/date-only";

/** Why a check-in / check-out pair is not a valid stay, or null when it is. */
export function stayError(checkIn: Date, checkOut: Date): string | null {
  const nights = daysBetween(checkIn, checkOut);
  if (nights < 1) {
    return "checkOut must be after checkIn";
  }
  if (nights > MAX_NIGHTS) {
    return `a stay may not exceed ${MAX_NIGHTS} nights`;
  }
  return null;
}

/** 400 VALIDATION_ERROR for an invalid stay (`message` from `stayError`). */
export function invalidStay(message: string): BadRequestException {
  return new BadRequestException({
    code: "VALIDATION_ERROR",
    message,
    errors: [{ field: "checkOut", message }],
  });
}

/** Throws 400 VALIDATION_ERROR when the stay is empty, reversed or too long. */
export function assertValidStay(checkIn: Date, checkOut: Date): void {
  const error = stayError(checkIn, checkOut);
  if (error) {
    throw invalidStay(error);
  }
}
