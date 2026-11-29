import { beforeEach, describe, expect, it, vi } from "vitest";
import { endOfDay } from "date-fns";
import { fetchCall, jsonResponse, stubLocalStorage } from "@/test/memory-storage";

// Force the real-API code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: false }));

const { auditService } = await import("@/services/audit.service");

const BASE = "http://localhost:7003/api";

describe("auditService (real API)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    stubLocalStorage({ "auth-token": "t1" });
    fetchMock = vi
      .fn()
      .mockImplementation(() => Promise.resolve(jsonResponse(200, { data: [], meta: {} })));
    vi.stubGlobal("fetch", fetchMock);
  });

  it("list GETs /audit without a query string by default", async () => {
    const page = { data: [], meta: { total: 0, page: 1, limit: 20 } };
    fetchMock.mockResolvedValueOnce(jsonResponse(200, page));

    await expect(auditService.list()).resolves.toEqual(page);
    expect(fetchCall(fetchMock)).toEqual({ url: `${BASE}/audit`, method: "GET", body: undefined });
  });

  it("list sends every filter, role=SYSTEM and `to` as the end of that day", async () => {
    const from = new Date(2026, 10, 1);
    const to = new Date(2026, 10, 29);
    await auditService.list({
      page: 2,
      limit: 20,
      action: "listing.approve",
      role: "SYSTEM",
      from,
      to,
      organizationId: "org-9",
    });
    const params = new URLSearchParams({
      page: "2",
      limit: "20",
      action: "listing.approve",
      role: "SYSTEM",
      from: from.toISOString(),
      to: endOfDay(to).toISOString(),
      organizationId: "org-9",
    });
    expect(fetchCall(fetchMock).url).toBe(`${BASE}/audit?${params.toString()}`);
  });

  it("getById unwraps { data }", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { data: { id: "a1" } }));

    await expect(auditService.getById("a1")).resolves.toEqual({ id: "a1" });
    expect(fetchCall(fetchMock).url).toBe(`${BASE}/audit/a1`);
  });
});
