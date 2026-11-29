import { Booking, BookingStatus, ListingCalendarBlock, OtaPlatform } from "@prisma/client";
import { daysBetween, toDateKey } from "../../common/utils/date-only";

/** A booking row with the property name the wire shape carries. */
export type BookingWithProperty = Booking & { property: { name: string } };

/** A calendar block with its listing's title and property. */
export type CalendarBlockWithListing = ListingCalendarBlock & {
  listing: { title: string; property_id: string };
};

/**
 * `GET/POST/PATCH /api/bookings*` wire shape (snake_case like PropertyResponse). `check_in` /
 * `check_out` are date-only "YYYY-MM-DD"; `check_out` is the departure day (exclusive).
 * `total_amount` is in whole currency units.
 */
export interface BookingResponse {
  id: string;
  organization_id: string;
  property_id: string;
  property_name: string;
  listing_id: string | null;
  guest_name: string;
  guest_email: string | null;
  check_in: string;
  check_out: string;
  nights: number;
  total_amount: number;
  currency: string;
  source: OtaPlatform | null;
  external_ref: string | null;
  status: BookingStatus;
  cancelled_at: string | null;
  cancel_reason: string | null;
  created_at: string;
  updated_at: string;
}

/** A listing calendar block; `end_date` is the last blocked day (inclusive). */
export interface CalendarBlockResponse {
  id: string;
  listing_id: string;
  listing_title: string;
  property_id: string;
  start_date: string;
  end_date: string;
  reason: string | null;
}

export function toBookingResponse(booking: BookingWithProperty): BookingResponse {
  return {
    id: booking.id,
    organization_id: booking.organization_id,
    property_id: booking.property_id,
    property_name: booking.property.name,
    listing_id: booking.listing_id,
    guest_name: booking.guestName,
    guest_email: booking.guestEmail,
    check_in: toDateKey(booking.checkIn),
    check_out: toDateKey(booking.checkOut),
    nights: daysBetween(booking.checkIn, booking.checkOut),
    total_amount: booking.totalAmount,
    currency: booking.currency,
    source: booking.source,
    external_ref: booking.externalRef,
    status: booking.status,
    cancelled_at: booking.cancelledAt?.toISOString() ?? null,
    cancel_reason: booking.cancelReason,
    created_at: booking.created_at.toISOString(),
    updated_at: booking.updated_at.toISOString(),
  };
}

export function toCalendarBlockResponse(block: CalendarBlockWithListing): CalendarBlockResponse {
  return {
    id: block.id,
    listing_id: block.listing_id,
    listing_title: block.listing.title,
    property_id: block.listing.property_id,
    start_date: toDateKey(block.startDate),
    end_date: toDateKey(block.endDate),
    reason: block.reason,
  };
}
