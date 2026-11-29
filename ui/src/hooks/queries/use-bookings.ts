import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { reportKeys } from "@/hooks/queries/use-reports";
import { bookingsService } from "@/services/bookings.service";
import type {
  BookingCalendarRange,
  BookingsQuery,
  CreateBookingInput,
  UpdateBookingInput,
} from "@/types/booking.types";

export const bookingKeys = {
  all: ["bookings"] as const,
  list: (query: BookingsQuery) => ["bookings", "list", query] as const,
  calendar: (range: BookingCalendarRange) => ["bookings", "calendar", range] as const,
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
