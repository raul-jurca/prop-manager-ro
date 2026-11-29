import { USE_MOCKS } from "@/lib/use-mocks";
import { apiClient, ApiError } from "@/lib/api-client";
import { paginate, toQueryString } from "@/lib/pagination";
import { delay } from "@/lib/delay";
import { buildMockBookings, buildMockCalendarBlocks } from "@/data/mock-bookings";
import { getUserByRole, properties } from "@/data/mockData";
import { readStoredRole } from "@/lib/demo-role";
import type {
  Booking,
  BookingCalendar,
  BookingCalendarRange,
  BookingsPage,
  BookingsQuery,
  CalendarBlock,
  CreateBookingInput,
  UpdateBookingInput,
} from "@/types/booking.types";

/** Page size when the query names none (the API's default too). */
const BOOKINGS_PAGE_SIZE = 20;

const DAY_MS = 86_400_000;

// One in-memory store so create / update / cancel persist across navigation (demo mode).
let _bookings: Booking[] | null = null;
let _blocks: CalendarBlock[] | null = null;
let _createdCount = 0;

/** Test hook: forget the demo bookings so the next call starts from the seed again. */
export function resetMockBookings(): void {
  _bookings = null;
  _blocks = null;
}

function bookingsStore(): Booking[] {
  if (_bookings === null) _bookings = buildMockBookings();
  return _bookings;
}

function blocksStore(): CalendarBlock[] {
  if (_blocks === null) _blocks = buildMockCalendarBlocks();
  return _blocks;
}

/** Like the API: an OWNER only sees bookings of the properties they own (`null` = everything). */
function visiblePropertyIds(): Set<string> | null {
  const user = getUserByRole(readStoredRole());
  if (user.role !== "OWNER") return null;
  return new Set(properties.filter((p) => p.owner_id === user.id).map((p) => p.id));
}

const isVisible = (visible: Set<string> | null, propertyId: string) =>
  visible === null || visible.has(propertyId);

/** Date-only part of a date-only or ISO string. */
const day = (value: string) => value.slice(0, 10);

/** Stay overlapping `[from, to]` (both inclusive days; `check_out` is exclusive). */
function overlapsRange(b: Booking, from?: string, to?: string): boolean {
  return (!to || b.check_in <= day(to)) && (!from || b.check_out > day(from));
}

function validationError(message: string): ApiError {
  return new ApiError(400, message, { code: "VALIDATION_ERROR" });
}

function notFound(): ApiError {
  return new ApiError(404, "Booking not found", { code: "NOT_FOUND" });
}

function findVisible(id: string): Booking {
  const row = bookingsStore().find((b) => b.id === id);
  if (!row || !isVisible(visiblePropertyIds(), row.property_id)) throw notFound();
  return row;
}

function nightsBetween(checkIn: string, checkOut: string): number {
  return Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / DAY_MS);
}

/** A strict, real `YYYY-MM-DD` date (no `2026-02-30` rolled over into March). */
function isYmd(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function assertStay(checkIn: string, checkOut: string): void {
  if (!isYmd(checkIn) || !isYmd(checkOut)) throw validationError("dates must be YYYY-MM-DD");
  const nights = nightsBetween(checkIn, checkOut);
  if (!(nights > 0) || nights > 365) throw validationError("checkOut must be after checkIn");
}

function assertAmount(amount: number): void {
  if (!Number.isInteger(amount) || amount < 0) {
    throw validationError("totalAmount must be a non-negative integer");
  }
}

/** Like the API: only SYSTEM_ADMINISTRATOR, ORG_ADMIN and PUBLISHING_MANAGER write bookings. */
function assertCanWrite(): void {
  const { role } = getUserByRole(readStoredRole());
  if (role !== "SYSTEM_ADMINISTRATOR" && role !== "ORG_ADMIN" && role !== "PUBLISHING_MANAGER") {
    throw new ApiError(403, "Forbidden", { code: "FORBIDDEN" });
  }
}

const MAX_CALENDAR_DAYS = 366;

/** The confirmed stay of the property overlapping `[checkIn, checkOut)`, other than `exceptId`. */
function assertNoOverlap(
  propertyId: string,
  checkIn: string,
  checkOut: string,
  exceptId?: string,
): void {
  const conflict = bookingsStore().find(
    (b) =>
      b.id !== exceptId &&
      b.property_id === propertyId &&
      b.status === "CONFIRMED" &&
      b.check_in < checkOut &&
      b.check_out > checkIn,
  );
  if (conflict) {
    throw new ApiError(409, "The stay overlaps another booking", {
      code: "BOOKING_OVERLAP",
      body: { code: "BOOKING_OVERLAP", conflictingBookingId: conflict.id },
    });
  }
}

function replace(row: Booking): Booking {
  _bookings = bookingsStore().map((b) => (b.id === row.id ? row : b));
  return row;
}

/** Visible bookings matching the query's filters, `check_in` asc then `created_at` (the API order). */
function filterBookings(query: BookingsQuery): Booking[] {
  if (query.from && query.to && day(query.from) > day(query.to)) {
    throw validationError("from must not be after to");
  }
  const visible = visiblePropertyIds();
  return bookingsStore()
    .filter(
      (b) =>
        isVisible(visible, b.property_id) &&
        (!query.propertyId || b.property_id === query.propertyId) &&
        (!query.listingId || b.listing_id === query.listingId) &&
        (!query.status || b.status === query.status) &&
        overlapsRange(b, query.from, query.to),
    )
    .sort(
      (a, b) => a.check_in.localeCompare(b.check_in) || a.created_at.localeCompare(b.created_at),
    );
}

function mockList(query: BookingsQuery): BookingsPage {
  return paginate(filterBookings(query), query.page ?? 1, query.limit ?? BOOKINGS_PAGE_SIZE);
}

function mockCalendar({ from, to, propertyId }: BookingCalendarRange): BookingCalendar {
  if ((Date.parse(day(to)) - Date.parse(day(from))) / DAY_MS + 1 > MAX_CALENDAR_DAYS) {
    throw validationError(`the range may span at most ${MAX_CALENDAR_DAYS} days`);
  }
  const visible = visiblePropertyIds();
  const inScope = (id: string) => isVisible(visible, id) && (!propertyId || id === propertyId);
  return {
    bookings: filterBookings({ from, to, propertyId, status: "CONFIRMED" }),
    blocks: blocksStore().filter(
      (b) => inScope(b.property_id) && b.start_date <= day(to) && b.end_date >= day(from),
    ),
  };
}

function mockCreate(input: CreateBookingInput): Booking {
  assertCanWrite();
  const property = properties.find((p) => p.id === input.propertyId);
  if (!property || !isVisible(visiblePropertyIds(), property.id)) {
    throw new ApiError(404, "Property not found", { code: "NOT_FOUND" });
  }
  const guestName = input.guestName.trim();
  if (!guestName) throw validationError("guestName must not be empty");
  assertAmount(input.totalAmount);
  assertStay(input.checkIn, input.checkOut);
  assertNoOverlap(property.id, input.checkIn, input.checkOut);
  const now = new Date().toISOString();
  const row: Booking = {
    id: `booking-new-${++_createdCount}`,
    organization_id: property.organization_id,
    property_id: property.id,
    property_name: property.name,
    listing_id: input.listingId ?? null,
    guest_name: guestName,
    guest_email: input.guestEmail ?? null,
    check_in: input.checkIn,
    check_out: input.checkOut,
    nights: nightsBetween(input.checkIn, input.checkOut),
    total_amount: input.totalAmount,
    currency: input.currency ?? "RON",
    source: input.source ?? null,
    external_ref: input.externalRef ?? null,
    status: "CONFIRMED",
    cancelled_at: null,
    cancel_reason: null,
    created_at: now,
    updated_at: now,
  };
  _bookings = [...bookingsStore(), row];
  return row;
}

function mockUpdate(id: string, input: UpdateBookingInput): Booking {
  assertCanWrite();
  const row = findVisible(id);
  if (row.status === "CANCELLED") {
    throw new ApiError(409, "A cancelled booking cannot be changed", { code: "CONFLICT" });
  }
  const guestName = input.guestName?.trim();
  if (guestName === "") throw validationError("guestName must not be empty");
  if (input.totalAmount !== undefined) assertAmount(input.totalAmount);
  const checkIn = input.checkIn ?? row.check_in;
  const checkOut = input.checkOut ?? row.check_out;
  if (checkIn !== row.check_in || checkOut !== row.check_out) {
    assertStay(checkIn, checkOut);
    assertNoOverlap(row.property_id, checkIn, checkOut, row.id);
  }
  return replace({
    ...row,
    listing_id: input.listingId !== undefined ? input.listingId : row.listing_id,
    guest_name: guestName ?? row.guest_name,
    guest_email: input.guestEmail !== undefined ? input.guestEmail : row.guest_email,
    check_in: checkIn,
    check_out: checkOut,
    nights: nightsBetween(checkIn, checkOut),
    total_amount: input.totalAmount ?? row.total_amount,
    currency: input.currency ?? row.currency,
    source: input.source !== undefined ? input.source : row.source,
    external_ref: input.externalRef !== undefined ? input.externalRef : row.external_ref,
    updated_at: new Date().toISOString(),
  });
}

function mockCancel(id: string, reason?: string): Booking {
  assertCanWrite();
  const row = findVisible(id);
  if (row.status === "CANCELLED") {
    throw new ApiError(409, "The booking is already cancelled", { code: "CONFLICT" });
  }
  const now = new Date().toISOString();
  return replace({
    ...row,
    status: "CANCELLED",
    cancelled_at: now,
    cancel_reason: reason ?? null,
    updated_at: now,
  });
}

const bookingPath = (id: string, suffix: string, organizationId?: string) =>
  `/bookings/${encodeURIComponent(id)}${suffix}${toQueryString({ organizationId })}`;

export const bookingsService = {
  async list(query: BookingsQuery = {}): Promise<BookingsPage> {
    if (USE_MOCKS) {
      await delay(200);
      return mockList(query);
    }
    const { organizationId, propertyId, listingId, from, to, status, page, limit } = query;
    return apiClient.get<BookingsPage>(
      `/bookings${toQueryString({ organizationId, propertyId, listingId, from, to, status, page, limit })}`,
    );
  },

  async getCalendar(range: BookingCalendarRange): Promise<BookingCalendar> {
    if (USE_MOCKS) {
      await delay(200);
      return mockCalendar(range);
    }
    const { organizationId, from, to, propertyId } = range;
    const res = await apiClient.get<{ data: BookingCalendar }>(
      `/bookings/calendar${toQueryString({ organizationId, from, to, propertyId })}`,
    );
    return res.data;
  },

  /** `organizationId` (every method): required by the API for a SYSTEM_ADMINISTRATOR. */
  async getById(id: string, organizationId?: string): Promise<Booking> {
    if (USE_MOCKS) {
      await delay(150);
      return findVisible(id);
    }
    const res = await apiClient.get<{ data: Booking }>(bookingPath(id, "", organizationId));
    return res.data;
  },

  async create(input: CreateBookingInput, organizationId?: string): Promise<Booking> {
    if (USE_MOCKS) {
      await delay(300);
      return mockCreate(input);
    }
    const res = await apiClient.post<{ data: Booking }>(
      `/bookings${toQueryString({ organizationId })}`,
      input,
    );
    return res.data;
  },

  async update(id: string, input: UpdateBookingInput, organizationId?: string): Promise<Booking> {
    if (USE_MOCKS) {
      await delay(300);
      return mockUpdate(id, input);
    }
    const res = await apiClient.patch<{ data: Booking }>(
      bookingPath(id, "", organizationId),
      input,
    );
    return res.data;
  },

  async cancel(id: string, reason?: string, organizationId?: string): Promise<Booking> {
    if (USE_MOCKS) {
      await delay(200);
      return mockCancel(id, reason);
    }
    const res = await apiClient.post<{ data: Booking }>(
      bookingPath(id, "/cancel", organizationId),
      reason ? { reason } : {},
    );
    return res.data;
  },
};
