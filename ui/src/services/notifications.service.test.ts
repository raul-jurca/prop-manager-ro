import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchCall, jsonResponse, stubLocalStorage } from "@/test/memory-storage";

// Force the real-API code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: false }));

const { notificationsService } = await import("@/services/notifications.service");

const BASE = "http://localhost:7003/api";

describe("notificationsService (real API)", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    stubLocalStorage({ "auth-token": "t1" });
    fetchMock = vi
      .fn()
      .mockImplementation(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal("fetch", fetchMock);
  });

  it("list GETs /notifications without a query string by default", async () => {
    const page = { data: [], meta: { total: 0, page: 1, limit: 20, unread: 0 } };
    fetchMock.mockResolvedValueOnce(jsonResponse(200, page));

    await expect(notificationsService.list()).resolves.toEqual(page);
    expect(fetchCall(fetchMock)).toEqual({
      url: `${BASE}/notifications`,
      method: "GET",
      body: undefined,
    });
  });

  it("list sends page, limit, unread / read and the category as type=", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(200, { data: [], meta: {} })));

    await notificationsService.list({ page: 2, limit: 10, unread: true, category: "approval" });
    expect(fetchCall(fetchMock).url).toBe(
      `${BASE}/notifications?page=2&limit=10&unread=1&type=LISTING_APPROVED%2CLISTING_PUBLISHED`,
    );

    await notificationsService.list({ read: true, category: "return" });
    expect(fetchCall(fetchMock).url).toBe(`${BASE}/notifications?read=1&type=LISTING_RETURNED`);
  });

  it("list sends no type= for a demo-only category", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(200, { data: [], meta: {} })));

    await notificationsService.list({ limit: 5, category: "booking" });
    expect(fetchCall(fetchMock).url).toBe(`${BASE}/notifications?limit=5`);
  });

  it("markRead POSTs /notifications/:id/read and returns the row", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { id: "n1", readAt: "x" }));

    await expect(notificationsService.markRead("n1")).resolves.toEqual({ id: "n1", readAt: "x" });
    expect(fetchCall(fetchMock)).toEqual({
      url: `${BASE}/notifications/n1/read`,
      method: "POST",
      body: {},
    });
  });

  it.each([
    [
      "markAllRead",
      () => notificationsService.markAllRead(),
      "/notifications/read-all",
      "POST",
      {},
    ],
    ["remove", () => notificationsService.remove("n1"), "/notifications/n1", "DELETE", undefined],
    [
      "removeRead",
      () => notificationsService.removeRead(),
      "/notifications/read",
      "DELETE",
      undefined,
    ],
  ])("%s calls %s", async (_name, call, path, method, body) => {
    await expect(call()).resolves.toBeUndefined();
    expect(fetchCall(fetchMock)).toEqual({ url: `${BASE}${path}`, method, body });
  });
});
