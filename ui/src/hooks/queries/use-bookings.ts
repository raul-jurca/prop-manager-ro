import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { reportKeys } from "@/hooks/queries/use-reports";
import { newestFirst } from "@/lib/booking-calendar";
import { bookingsService } from "@/services/bookings.service";
import type {
  Booking,
  BookingCalendarRange,
  BookingsPage,
  BookingsQuery,
  CreateBookingInput,
  UpdateBookingInput,
} from "@/types/booking.types";

export const bookingKeys = {
  all: ["bookings"] as const,
  list: (query: BookingsQuery) => ["bookings", "list", query] as const,
  calendar: (range: BookingCalendarRange) => ["bookings", "calendar", range] as const,
  latest: (query: BookingsQuery, count: number) => ["bookings", "latest", query, count] as const,
  detail: (id: string, organizationId?: string) =>
    ["bookings", "detail", id, organizationId ?? null] as const,
};

export function useBookings(query: BookingsQuery = {}, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: bookingKeys.list(query),
    queryFn: () => bookingsService.list(query),
    placeholderData: keepPreviousData,
    enabled: options.enabled ?? true,
  });
}

/** Confirmed bookings + calendar blocks overlapping `[from, to]`; keeps the previous range while the next loads. */
export function useBookingCalendar(range: BookingCalendarRange) {
  return useQuery({
    queryKey: bookingKeys.calendar(range),
    queryFn: () => bookingsService.getCalendar(range),
    placeholderData: keepPreviousData,
  });
}

/**
 * The `count` bookings with the latest check-in matching `query`, newest first. The API lists
 * `check_in` ascending, so this reads the first page for the total, then the last page(s).
 * TODO(api-sort): one `limit: count` call once `GET /bookings` accepts a descending order.
 */
export async function fetchLatestBookings(
  list: (query: BookingsQuery) => Promise<BookingsPage>,
  query: BookingsQuery,
  count: number,
): Promise<Booking[]> {
  const first = await list({ ...query, page: 1, limit: count });
  const { total } = first.meta;
  if (total <= count) return newestFirst(first.data);
  const lastPage = Math.ceil(total / count);
  // A partial last page needs the one before it to fill `count` rows.
  const pages = total % count === 0 ? [lastPage] : [lastPage - 1, lastPage];
  const results = await Promise.all(
    pages.map((page) => (page === 1 ? first : list({ ...query, page, limit: count }))),
  );
  return newestFirst(results.flatMap((r) => r.data)).slice(0, count);
}

/** The `count` most recent bookings (by check-in) matching `query` — `/owner/reports` transactions. */
export function useLatestBookings(query: BookingsQuery, count: number) {
  return useQuery({
    queryKey: bookingKeys.latest(query, count),
    queryFn: () => fetchLatestBookings((q) => bookingsService.list(q), query, count),
  });
}

/** `organizationId` (here and in the mutation variables): required by the API for a SYSTEM_ADMINISTRATOR. */
export function useBooking(id: string, organizationId?: string) {
  return useQuery({
    queryKey: bookingKeys.detail(id, organizationId),
    queryFn: () => bookingsService.getById(id, organizationId),
    enabled: !!id,
  });
}

/** Booking writes change the calendar, the lists and the revenue / occupancy reports. */
function useBookingMutation<TVars, TData>(fn: (vars: TVars) => Promise<TData>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: bookingKeys.all });
      void qc.invalidateQueries({ queryKey: reportKeys.all });
    },
  });
}

export function useCreateBooking() {
  return useBookingMutation(
    ({ input, organizationId }: { input: CreateBookingInput; organizationId?: string }) =>
      bookingsService.create(input, organizationId),
  );
}

export function useUpdateBooking() {
  return useBookingMutation(
    ({
      id,
      data,
      organizationId,
    }: {
      id: string;
      data: UpdateBookingInput;
      organizationId?: string;
    }) => bookingsService.update(id, data, organizationId),
  );
}

export function useCancelBooking() {
  return useBookingMutation(
    ({ id, reason, organizationId }: { id: string; reason?: string; organizationId?: string }) =>
      bookingsService.cancel(id, reason, organizationId),
  );
}
