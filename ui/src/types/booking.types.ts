// Bookings — the wire shapes of `/api/bookings` (api/CLAUDE.md §3 BOOKINGS MODULE).
import type { OtaPlatform } from "@/types/ota.types";

export type BookingStatus = "CONFIRMED" | "CANCELLED";

/** Where a booking came from (Prisma `OtaPlatform`); `null` on the wire = direct / manual. */
export type BookingSource = OtaPlatform;

/**
 * `BookingResponse`. Dates are date-only `"YYYY-MM-DD"`; `check_out` is **exclusive** (the
 * departure day). `total_amount` is an integer in whole currency units.
 */
export interface Booking {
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
  source: BookingSource | null;
  external_ref: string | null;
  status: BookingStatus;
  cancelled_at: string | null;
  cancel_reason: string | null;
  created_at: string;
  updated_at: string;
}

/** `CalendarBlockResponse` — date-only, `end_date` **inclusive** (listing-editor semantics). */
export interface CalendarBlock {
  id: string;
  listing_id: string;
  listing_title: string;
  property_id: string;
  start_date: string;
  end_date: string;
  reason: string | null;
}

export interface BookingCalendar {
  /** `CONFIRMED` bookings overlapping the range, unpaginated. */
  bookings: Booking[];
  blocks: CalendarBlock[];
}

/** `from` / `to` select stays **overlapping** `[from, to]` (date-only, local calendar day). */
export interface BookingsQuery {
  /** Required by the API for a SYSTEM_ADMINISTRATOR (no organization of their own); ignored by the mock. */
  organizationId?: string;
  propertyId?: string;
  listingId?: string;
  from?: string;
  to?: string;
  status?: BookingStatus;
  page?: number;
  limit?: number;
}

export interface BookingsPage {
  data: Booking[];
  meta: { total: number; page: number; limit: number };
}

/** `GET /bookings/calendar` — both ends required, `from ≤ to`, span ≤ 366 days. */
export interface BookingCalendarRange {
  /** Required by the API for a SYSTEM_ADMINISTRATOR; ignored by the mock. */
  organizationId?: string;
  from: string;
  to: string;
  propertyId?: string;
}

export interface CreateBookingInput {
  propertyId: string;
  listingId?: string;
  guestName: string;
  guestEmail?: string;
  checkIn: string;
  checkOut: string;
  totalAmount: number;
  /** ISO 4217, defaults to `RON`. */
  currency?: string;
  source?: BookingSource;
  externalRef?: string;
}

/** Every field optional; `null` clears the nullable ones. */
export interface UpdateBookingInput {
  listingId?: string | null;
  guestName?: string;
  guestEmail?: string | null;
  checkIn?: string;
  checkOut?: string;
  totalAmount?: number;
  currency?: string;
  source?: BookingSource | null;
  externalRef?: string | null;
}
