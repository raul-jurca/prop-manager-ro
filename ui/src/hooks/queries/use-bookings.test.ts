import { describe, expect, it, vi } from "vitest";
import { fetchLatestBookings } from "@/hooks/queries/use-bookings";
import { paginate } from "@/lib/pagination";
import type { Booking, BookingsQuery } from "@/types/booking.types";

/** `n` bookings with ascending check-ins (the API order), ids `b1..bn`. */
function rows(n: number): Booking[] {
  return Array.from(
    { length: n },
    (_, i) =>
      ({
        id: `b${i + 1}`,
        check_in: `2026-${String(Math.floor(i / 28) + 1).padStart(2, "0")}-${String((i % 28) + 1).padStart(2, "0")}`,
        created_at: "2026-01-01T00:00:00.000Z",
      }) as Booking,
  );
}

function listOf(all: Booking[]) {
  return vi.fn((query: BookingsQuery) =>
    Promise.resolve(paginate(all, query.page ?? 1, query.limit ?? 20)),
  );
}

describe("fetchLatestBookings", () => {
  it("returns a single short page newest first", async () => {
    const list = listOf(rows(3));
    const result = await fetchLatestBookings(list, { from: "2026-01-01" }, 10);
    expect(result.map((b) => b.id)).toEqual(["b3", "b2", "b1"]);
    expect(list).toHaveBeenCalledTimes(1);
    expect(list).toHaveBeenCalledWith({ from: "2026-01-01", page: 1, limit: 10 });
  });

  it("reads the last two pages when the last one is partial", async () => {
    const list = listOf(rows(25));
    const result = await fetchLatestBookings(list, {}, 10);
    expect(result.map((b) => b.id)).toEqual([
      "b25",
      "b24",
      "b23",
      "b22",
      "b21",
      "b20",
      "b19",
      "b18",
      "b17",
      "b16",
    ]);
    expect(list.mock.calls.map(([q]) => q.page)).toEqual([1, 2, 3]);
  });

  it("reads only the last page when it is full, reusing page 1 when it is one of them", async () => {
    const full = listOf(rows(30));
    const latest = await fetchLatestBookings(full, {}, 10);
    expect(latest[0].id).toBe("b30");
    expect(latest).toHaveLength(10);
    expect(full.mock.calls.map(([q]) => q.page)).toEqual([1, 3]);

    const twoPages = listOf(rows(15));
    const result = await fetchLatestBookings(twoPages, {}, 10);
    expect(result.map((b) => b.id)).toEqual(
      rows(15)
        .slice(5)
        .map((b) => b.id)
        .reverse(),
    );
    expect(twoPages.mock.calls.map(([q]) => q.page)).toEqual([1, 2]);
  });
});
