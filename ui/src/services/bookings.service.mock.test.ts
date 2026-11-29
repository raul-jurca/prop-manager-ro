import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import { stubLocalStorage } from "@/test/memory-storage";

// Force the mock (demo) code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: true }));
// Skip the artificial demo latency.
vi.mock("@/lib/delay", () => ({ delay: () => Promise.resolve() }));

const { bookingsService, resetMockBookings } = await import("@/services/bookings.service");

// Mid-November 2026: the current month is November, the history June..October.
const NOW = new Date(2026, 10, 15, 12);

async function rejection(promise: Promise<unknown>): Promise<ApiError> {
  const error = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

describe("bookingsService (mock mode)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: NOW });
    vi.unstubAllGlobals();
    // A role that may write bookings (the demo OWNER only reads).
    stubLocalStorage({ "demo-role": "ORG_ADMIN" });
    resetMockBookings();
  });
  afterEach(() => vi.useRealTimers());

  it("pages the demo bookings 20 at a time, check-in ascending", async () => {
    const first = await bookingsService.list();
    expect(first.meta).toEqual({ total: 30, page: 1, limit: 20 });
    expect(first.data).toHaveLength(20);
    const checkIns = first.data.map((b) => b.check_in);
    expect([...checkIns].sort()).toEqual(checkIns);
    expect(first.data[0].check_in.startsWith("2026-06")).toBe(true);

    const second = await bookingsService.list({ page: 2 });
    expect(second.data).toHaveLength(10);
  });

  it("filters by property, status and overlapping range", async () => {
    const november = await bookingsService.list({
      from: "2026-11-01",
      to: "2026-11-30",
      limit: 100,
    });
    expect(
      november.data.every((b) => b.check_out > "2026-11-01" && b.check_in <= "2026-11-30"),
    ).toBe(true);
    expect(november.meta.total).toBe(10);

    const confirmed = await bookingsService.list({
      from: "2026-11-01",
      to: "2026-11-30",
      status: "CONFIRMED",
    });
    expect(confirmed.meta.total).toBe(9);

    const cancelled = await bookingsService.list({ status: "CANCELLED" });
    expect(cancelled.data.map((b) => b.id)).toEqual(["booking-cancelled"]);

    const prop3 = await bookingsService.list({ propertyId: "prop-3", limit: 100 });
    expect(prop3.data.every((b) => b.property_id === "prop-3")).toBe(true);

    // A stay ending on `from` (check-out exclusive) does not overlap.
    const edge = await bookingsService.list({
      propertyId: "prop-1",
      from: "2026-11-06",
      to: "2026-11-06",
    });
    expect(edge.data.map((b) => b.check_in)).toEqual([]);
  });

  it("getCalendar returns confirmed bookings and blocks overlapping the range", async () => {
    const calendar = await bookingsService.getCalendar({ from: "2026-11-01", to: "2026-11-30" });
    expect(calendar.bookings).toHaveLength(9);
    expect(calendar.bookings.every((b) => b.status === "CONFIRMED")).toBe(true);
    expect(calendar.blocks.map((b) => [b.property_id, b.start_date, b.end_date])).toEqual([
      ["prop-1", "2026-11-12", "2026-11-13"],
      ["prop-2", "2026-11-17", "2026-11-19"],
    ]);

    const prop1 = await bookingsService.getCalendar({
      from: "2026-11-13",
      to: "2026-11-13",
      propertyId: "prop-1",
    });
    expect(prop1.blocks.map((b) => b.id)).toEqual(["block-1"]);
    expect(prop1.bookings).toEqual([]);

    expect(
      (await rejection(bookingsService.getCalendar({ from: "2026-12-01", to: "2026-11-01" })))
        .status,
    ).toBe(400);
  });

  it("creates a booking, rejects an overlap with 409 BOOKING_OVERLAP and accepts a back-to-back stay", async () => {
    const created = await bookingsService.create({
      propertyId: "prop-3",
      guestName: "  Dan Pop ",
      checkIn: "2026-12-01",
      checkOut: "2026-12-04",
      totalAmount: 600,
    });
    expect(created).toMatchObject({
      guest_name: "Dan Pop",
      nights: 3,
      currency: "RON",
      status: "CONFIRMED",
      property_name: "Studio Herastrău",
    });
    await expect(bookingsService.getById(created.id)).resolves.toEqual(created);

    const overlap = await rejection(
      bookingsService.create({
        propertyId: "prop-3",
        guestName: "X",
        checkIn: "2026-12-03",
        checkOut: "2026-12-05",
        totalAmount: 1,
      }),
    );
    expect(overlap).toMatchObject({ status: 409, code: "BOOKING_OVERLAP" });
    expect(overlap.body).toMatchObject({ conflictingBookingId: created.id });

    await expect(
      bookingsService.create({
        propertyId: "prop-3",
        guestName: "Y",
        checkIn: "2026-12-04",
        checkOut: "2026-12-06",
        totalAmount: 1,
      }),
    ).resolves.toMatchObject({ check_in: "2026-12-04" });
  });

  it("validates create input", async () => {
    const base = { guestName: "A", totalAmount: 1 };
    expect(
      (
        await rejection(
          bookingsService.create({
            ...base,
            propertyId: "nope",
            checkIn: "2026-12-01",
            checkOut: "2026-12-02",
          }),
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await rejection(
          bookingsService.create({
            ...base,
            propertyId: "prop-3",
            checkIn: "2026-12-02",
            checkOut: "2026-12-02",
          }),
        )
      ).status,
    ).toBe(400);
  });

  it("update re-checks the overlap excluding the booking itself", async () => {
    // booking-c1 = prop-1, Nov 2–6; booking-c2 = prop-1, Nov 8–12.
    await expect(
      bookingsService.update("booking-c1", { checkOut: "2026-11-07" }),
    ).resolves.toMatchObject({
      check_out: "2026-11-07",
      nights: 5,
    });
    const overlap = await rejection(
      bookingsService.update("booking-c1", { checkOut: "2026-11-09" }),
    );
    expect(overlap.code).toBe("BOOKING_OVERLAP");
    await expect(
      bookingsService.update("booking-c1", { guestEmail: "a@b.ro" }),
    ).resolves.toMatchObject({
      guest_email: "a@b.ro",
    });
  });

  it("cancel sets status / reason, a second cancel or an update is 409, and the stay no longer blocks", async () => {
    const cancelled = await bookingsService.cancel("booking-c2", "Guest request");
    expect(cancelled).toMatchObject({ status: "CANCELLED", cancel_reason: "Guest request" });
    expect(cancelled.cancelled_at).not.toBeNull();

    expect(await rejection(bookingsService.cancel("booking-c2"))).toMatchObject({
      status: 409,
      code: "CONFLICT",
    });
    expect(await rejection(bookingsService.update("booking-c2", { guestName: "Z" }))).toMatchObject(
      {
        status: 409,
        code: "CONFLICT",
      },
    );

    await expect(
      bookingsService.create({
        propertyId: "prop-1",
        guestName: "N",
        checkIn: "2026-11-08",
        checkOut: "2026-11-12",
        totalAmount: 1,
      }),
    ).resolves.toMatchObject({ status: "CONFIRMED" });
    expect((await rejection(bookingsService.cancel("missing"))).status).toBe(404);
  });

  it("rejects writes from roles the API refuses, and invalid input", async () => {
    const input = {
      propertyId: "prop-3",
      guestName: "A",
      checkIn: "2026-12-01",
      checkOut: "2026-12-02",
      totalAmount: 1,
    };
    for (const role of ["OWNER", "AGENT"]) {
      stubLocalStorage({ "demo-role": role });
      expect((await rejection(bookingsService.create(input))).status).toBe(403);
      expect((await rejection(bookingsService.cancel("booking-c1"))).status).toBe(403);
    }
    stubLocalStorage({ "demo-role": "PUBLISHING_MANAGER" });
    expect(
      (
        await rejection(
          bookingsService.create({ ...input, checkIn: "2026-02-30", checkOut: "2026-03-03" }),
        )
      ).status,
    ).toBe(400);
    expect((await rejection(bookingsService.create({ ...input, totalAmount: -1 }))).status).toBe(
      400,
    );
    expect((await rejection(bookingsService.create({ ...input, totalAmount: 1.5 }))).status).toBe(
      400,
    );
    expect(
      (await rejection(bookingsService.update("booking-c1", { guestName: "   " }))).status,
    ).toBe(400);
    expect(
      (await rejection(bookingsService.getCalendar({ from: "2026-01-01", to: "2027-01-02" })))
        .status,
    ).toBe(400);
    await expect(
      bookingsService.getCalendar({ from: "2026-01-01", to: "2027-01-01" }),
    ).resolves.toBeDefined();
  });

  it("hides bookings of properties the demo OWNER does not own", async () => {
    stubLocalStorage({ "demo-role": "OWNER" });
    const { properties } = await import("@/data/mockData");
    const prop3 = properties.find((p) => p.id === "prop-3");
    if (!prop3) throw new Error("prop-3 missing");
    const owner = prop3.owner_id;
    prop3.owner_id = "someone-else";
    try {
      const rows = await bookingsService.list({ propertyId: "prop-3" });
      expect(rows.meta.total).toBe(0);
      expect((await rejection(bookingsService.getById("booking-c8"))).status).toBe(404);
    } finally {
      prop3.owner_id = owner;
    }
  });
});
