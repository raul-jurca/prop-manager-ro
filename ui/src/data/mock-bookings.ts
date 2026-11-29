// Demo bookings + calendar blocks (mock mode), relative to `now` so the demo stays current: the
// current month carries the old `/owner/calendar` content (prop-1..3), the previous 5 months a few
// stays per property (so `/owner/reports` has a history), plus one cancelled stay.
import { listings, properties } from "@/data/mockData";
import { toYmd } from "@/lib/booking-calendar";
import type { Booking, BookingSource, CalendarBlock } from "@/types/booking.types";

interface StaySeed {
  propertyId: string;
  guest: string;
  /** Day of month of the check-in. */
  day: number;
  nights: number;
  amount: number;
  source: BookingSource | null;
}

const CURRENT_MONTH: StaySeed[] = [
  {
    propertyId: "prop-1",
    guest: "Familia Popescu",
    day: 2,
    nights: 4,
    amount: 1840,
    source: "Airbnb",
  },
  {
    propertyId: "prop-1",
    guest: "Mihai Ionescu",
    day: 8,
    nights: 4,
    amount: 2100,
    source: "Booking",
  },
  {
    propertyId: "prop-1",
    guest: "Familia Radu",
    day: 14,
    nights: 7,
    amount: 3520,
    source: "Airbnb",
  },
  {
    propertyId: "prop-1",
    guest: "Andreea Marin",
    day: 23,
    nights: 5,
    amount: 2340,
    source: "Booking",
  },
  {
    propertyId: "prop-2",
    guest: "Familia Stoica",
    day: 1,
    nights: 4,
    amount: 1320,
    source: "Booking",
  },
  {
    propertyId: "prop-2",
    guest: "George Vlad",
    day: 10,
    nights: 7,
    amount: 2240,
    source: "Airbnb",
  },
  {
    propertyId: "prop-2",
    guest: "Familia Munteanu",
    day: 20,
    nights: 6,
    amount: 1980,
    source: "Airbnb",
  },
  { propertyId: "prop-3", guest: "Ana Dobre", day: 4, nights: 5, amount: 980, source: "Airbnb" },
  {
    propertyId: "prop-3",
    guest: "Robert Pană",
    day: 15,
    nights: 7,
    amount: 1420,
    source: "Booking",
  },
];

const HISTORY_GUESTS = [
  "Elena Dumitrescu",
  "Familia Constantin",
  "Bogdan Stan",
  "Ioana Matei",
  "Familia Ene",
  "Vlad Neagu",
  "Cristina Ilie",
  "Familia Barbu",
];

const HISTORY_SOURCES: Array<BookingSource | null> = ["Airbnb", "Booking", null, "Airbnb", "VRBO"];

/** Stays per month for the history (non-overlapping per property: days 1–27 at most). */
const HISTORY_TEMPLATE: Array<Omit<StaySeed, "guest" | "source">> = [
  { propertyId: "prop-1", day: 3, nights: 5, amount: 2250 },
  { propertyId: "prop-1", day: 16, nights: 6, amount: 2880 },
  { propertyId: "prop-2", day: 6, nights: 4, amount: 1360 },
  { propertyId: "prop-3", day: 12, nights: 3, amount: 690 },
];

const DAY_MS = 86_400_000;

const listingOf = (propertyId: string) => listings.find((l) => l.property_id === propertyId);

function toBooking(id: string, seed: StaySeed, year: number, month: number): Booking {
  const checkIn = new Date(year, month, seed.day);
  const checkOut = new Date(year, month, seed.day + seed.nights);
  const property = properties.find((p) => p.id === seed.propertyId);
  const created = new Date(checkIn.getTime() - 14 * DAY_MS).toISOString();
  return {
    id,
    organization_id: property?.organization_id ?? "",
    property_id: seed.propertyId,
    property_name: property?.name ?? seed.propertyId,
    listing_id: listingOf(seed.propertyId)?.id ?? null,
    guest_name: seed.guest,
    guest_email: null,
    check_in: toYmd(checkIn),
    check_out: toYmd(checkOut),
    nights: seed.nights,
    total_amount: seed.amount,
    currency: "RON",
    source: seed.source,
    external_ref: null,
    status: "CONFIRMED",
    cancelled_at: null,
    cancel_reason: null,
    created_at: created,
    updated_at: created,
  };
}

/** Every demo booking, `check_in` ascending. */
export function buildMockBookings(now: Date = new Date()): Booking[] {
  const year = now.getFullYear();
  const month = now.getMonth();
  const rows: Booking[] = [];

  for (let offset = -5; offset <= -1; offset++) {
    HISTORY_TEMPLATE.forEach((stay, i) => {
      const n = (offset + 5) * HISTORY_TEMPLATE.length + i;
      const seed: StaySeed = {
        ...stay,
        // Vary the amounts a little from month to month.
        amount: stay.amount + ((n * 137) % 400),
        guest: HISTORY_GUESTS[n % HISTORY_GUESTS.length],
        source: HISTORY_SOURCES[n % HISTORY_SOURCES.length],
      };
      rows.push(toBooking(`booking-h${n + 1}`, seed, year, month + offset));
    });
  }

  CURRENT_MONTH.forEach((seed, i) => rows.push(toBooking(`booking-c${i + 1}`, seed, year, month)));

  const cancelled = toBooking(
    "booking-cancelled",
    {
      propertyId: "prop-3",
      guest: "Sorin Lazăr",
      day: 25,
      nights: 3,
      amount: 640,
      source: "Booking",
    },
    year,
    month,
  );
  const cancelledAt = new Date(new Date(year, month, 1).getTime() - 3 * DAY_MS).toISOString();
  rows.push({
    ...cancelled,
    status: "CANCELLED",
    cancelled_at: cancelledAt,
    updated_at: cancelledAt,
  });

  return rows.sort((a, b) => a.check_in.localeCompare(b.check_in));
}

/** Demo calendar blocks of the current month (`end_date` inclusive). */
export function buildMockCalendarBlocks(now: Date = new Date()): CalendarBlock[] {
  const year = now.getFullYear();
  const month = now.getMonth();
  const block = (id: string, propertyId: string, from: number, to: number): CalendarBlock => {
    const listing = listingOf(propertyId);
    return {
      id,
      listing_id: listing?.id ?? "",
      listing_title: listing?.title ?? "",
      property_id: propertyId,
      start_date: toYmd(new Date(year, month, from)),
      end_date: toYmd(new Date(year, month, to)),
      reason: null,
    };
  };
  return [block("block-1", "prop-1", 12, 13), block("block-2", "prop-2", 17, 19)];
}
