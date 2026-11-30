// Pure helper for `/owner/properties`: the month's occupancy / revenue per property, computed
// like `/owner/calendar` so both pages show the same numbers.
import { groupByProperty, monthStats } from "@/lib/booking-calendar";
import type { Booking } from "@/types/booking.types";

export interface OwnerPropertyStats {
  /** Booked nights of the month as a rounded percentage of its days (`occupancyPct`). */
  occupancy: number;
  /** `monthStats().estimatedRevenue` — per-night share of every booked night, rounded. */
  revenue: number;
}

/**
 * Occupancy / revenue of `year` / `month` (0-based) for each of `propertyIds`, from the
 * confirmed `bookings` of the month (every property's, as `GET /bookings/calendar` returns
 * them). A property without bookings gets zeros.
 */
export function ownerPropertyStats(
  bookings: readonly Booking[],
  propertyIds: readonly string[],
  year: number,
  month: number,
): Map<string, OwnerPropertyStats> {
  const byProperty = groupByProperty(bookings);
  return new Map(
    propertyIds.map((id) => {
      const { bookedDays, availableDays, estimatedRevenue } = monthStats(
        byProperty.get(id) ?? [],
        year,
        month,
      );
      const occupancy = Math.round((bookedDays / (bookedDays + availableDays)) * 100);
      return [id, { occupancy, revenue: estimatedRevenue }];
    }),
  );
}
