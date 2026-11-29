import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchCall, jsonResponse, stubLocalStorage } from "@/test/memory-storage";

// Force the real-API code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: false }));

const { reportsService } = await import("@/services/reports.service");

const BASE = "http://localhost:7003/api";
const range = { from: "2026-11-01T00:00:00.000Z", to: "2026-11-30T23:59:59.999Z" };

describe("reportsService (real API)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    stubLocalStorage({ "auth-token": "t1" });
    fetchMock = vi.fn().mockImplementation(() => Promise.resolve(jsonResponse(200, {})));
    vi.stubGlobal("fetch", fetchMock);
  });

  it.each([
    ["revenue", () => reportsService.getRevenue("o1", range)],
    ["occupancy", () => reportsService.getOccupancy("o1", range)],
  ])("%s sends organizationId, from and to", async (kind, call) => {
    await call();

    const url = new URL(fetchCall(fetchMock).url);
    expect(`${url.origin}${url.pathname}`).toBe(`${BASE}/reports/${kind}`);
    expect(Object.fromEntries(url.searchParams)).toEqual({ organizationId: "o1", ...range });
  });
});
