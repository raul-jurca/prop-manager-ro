import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import { fetchCall, jsonResponse, stubLocalStorage } from "@/test/memory-storage";

// Force the real-API code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: false }));

const { bookingsService } = await import("@/services/bookings.service");

const BASE = "http://localhost:7003/api";
const booking = { id: "b1", status: "CONFIRMED" };

describe("bookingsService (real API)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    stubLocalStorage({ "auth-token": "t1" });
    fetchMock = vi
      .fn()
      .mockImplementation(() => Promise.resolve(jsonResponse(200, { data: booking })));
    vi.stubGlobal("fetch", fetchMock);
  });

  it("list GETs /bookings without a query string by default and returns the page", async () => {
    const page = { data: [booking], meta: { total: 1, page: 1, limit: 20 } };
    fetchMock.mockResolvedValueOnce(jsonResponse(200, page));

    await expect(bookingsService.list()).resolves.toEqual(page);
    expect(fetchCall(fetchMock)).toEqual({
      url: `${BASE}/bookings`,
      method: "GET",
      body: undefined,
    });
  });

  it("list sends every filter, including status", async () => {
    await bookingsService.list({
      propertyId: "p1",
      listingId: "l1",
      from: "2026-11-01",
      to: "2026-11-30",
      status: "CANCELLED",
      page: 2,
      limit: 10,
    });
    expect(fetchCall(fetchMock).url).toBe(
      `${BASE}/bookings?propertyId=p1&listingId=l1&from=2026-11-01&to=2026-11-30&status=CANCELLED&page=2&limit=10`,
    );
  });

  it("getCalendar GETs /bookings/calendar and unwraps data", async () => {
    const calendar = { bookings: [booking], blocks: [] };
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { data: calendar }));

    await expect(
      bookingsService.getCalendar({ from: "2026-11-01", to: "2026-11-30", propertyId: "p1" }),
    ).resolves.toEqual(calendar);
    expect(fetchCall(fetchMock).url).toBe(
      `${BASE}/bookings/calendar?from=2026-11-01&to=2026-11-30&propertyId=p1`,
    );
  });

  it("getById, create and update unwrap data", async () => {
    await expect(bookingsService.getById("b 1")).resolves.toEqual(booking);
    expect(fetchCall(fetchMock).url).toBe(`${BASE}/bookings/b%201`);

    const input = {
      propertyId: "p1",
      guestName: "Ana",
      checkIn: "2026-12-01",
      checkOut: "2026-12-03",
      totalAmount: 500,
    };
    await expect(bookingsService.create(input)).resolves.toEqual(booking);
    expect(fetchCall(fetchMock)).toEqual({ url: `${BASE}/bookings`, method: "POST", body: input });

    await expect(bookingsService.update("b1", { guestEmail: null })).resolves.toEqual(booking);
    expect(fetchCall(fetchMock)).toEqual({
      url: `${BASE}/bookings/b1`,
      method: "PATCH",
      body: { guestEmail: null },
    });
  });

  it("sends organizationId (sysadmin) on reads and writes", async () => {
    await bookingsService.list({ organizationId: "o1", status: "CONFIRMED" });
    expect(fetchCall(fetchMock).url).toBe(`${BASE}/bookings?organizationId=o1&status=CONFIRMED`);
    await bookingsService.getCalendar({
      organizationId: "o1",
      from: "2026-11-01",
      to: "2026-11-30",
    });
    expect(fetchCall(fetchMock).url).toBe(
      `${BASE}/bookings/calendar?organizationId=o1&from=2026-11-01&to=2026-11-30`,
    );
    await bookingsService.getById("b1", "o1");
    expect(fetchCall(fetchMock).url).toBe(`${BASE}/bookings/b1?organizationId=o1`);
    await bookingsService.update("b1", { totalAmount: 2 }, "o1");
    expect(fetchCall(fetchMock).url).toBe(`${BASE}/bookings/b1?organizationId=o1`);
    await bookingsService.cancel("b1", undefined, "o1");
    expect(fetchCall(fetchMock).url).toBe(`${BASE}/bookings/b1/cancel?organizationId=o1`);
    await bookingsService.create(
      {
        propertyId: "p1",
        guestName: "A",
        checkIn: "2026-12-01",
        checkOut: "2026-12-02",
        totalAmount: 1,
      },
      "o1",
    );
    expect(fetchCall(fetchMock).url).toBe(`${BASE}/bookings?organizationId=o1`);
  });

  it("cancel POSTs /bookings/:id/cancel with the reason, or an empty body", async () => {
    await bookingsService.cancel("b1", "Guest request");
    expect(fetchCall(fetchMock)).toEqual({
      url: `${BASE}/bookings/b1/cancel`,
      method: "POST",
      body: { reason: "Guest request" },
    });

    await bookingsService.cancel("b1");
    expect(fetchCall(fetchMock).body).toEqual({});
  });

  it("surfaces a 409 BOOKING_OVERLAP as an ApiError with its code and body", async () => {
    const body = {
      statusCode: 409,
      code: "BOOKING_OVERLAP",
      message: "Overlap",
      conflictingBookingId: "b2",
    };
    fetchMock.mockResolvedValueOnce(jsonResponse(409, body));

    const error = await bookingsService
      .create({
        propertyId: "p1",
        guestName: "A",
        checkIn: "2026-12-01",
        checkOut: "2026-12-02",
        totalAmount: 1,
      })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 409, code: "BOOKING_OVERLAP", body });
  });
});
