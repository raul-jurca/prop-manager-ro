import { beforeEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, stubLocalStorage } from "@/test/memory-storage";

// Force the real-API code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: false }));

const { authService, isActiveSessionConflict } = await import("@/services/auth.service");
const { apiClient } = await import("@/lib/api-client");
const { onSessionTerminated } = await import("@/lib/session-events");

const BASE = "http://localhost:7003/api";

describe("authService (real API)", () => {
  let store: Map<string, string>;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    store = stubLocalStorage();
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  it("login stores the token on 200", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { token: "t1", expiresAt: "2030-01-01" }));

    const result = await authService.login("owner@demo.ro", "Password123!");

    expect(result).toEqual({ token: "t1", expiresAt: "2030-01-01" });
    expect(store.get("auth-token")).toBe("t1");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE}/auth/login`);
    expect(JSON.parse(init.body as string)).toEqual({
      email: "owner@demo.ro",
      password: "Password123!",
    });
  });

  it("login returns the ActiveSessionConflict on a 409 ACTIVE_SESSION_EXISTS", async () => {
    const conflict = {
      code: "ACTIVE_SESSION_EXISTS",
      confirmToken: "confirm-1",
      existingSession: {
        device: "Chrome on macOS",
        location: "Cluj",
        lastActivity: "2026-11-29T10:00:00.000Z",
        loginAt: "2026-11-29T09:00:00.000Z",
      },
    };
    fetchMock.mockResolvedValueOnce(jsonResponse(409, conflict));

    const result = await authService.login("owner@demo.ro", "Password123!");

    expect(isActiveSessionConflict(result)).toBe(true);
    expect(result).toEqual(conflict);
    expect(store.has("auth-token")).toBe(false);
  });

  it("login rethrows other errors", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { code: "UNAUTHENTICATED" }));

    await expect(authService.login("x@y.ro", "bad")).rejects.toMatchObject({ status: 401 });
  });

  it("confirmSessionOverride stores the token", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { token: "t2", expiresAt: "x" }));

    await authService.confirmSessionOverride("confirm-1");

    expect(store.get("auth-token")).toBe("t2");
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/auth/confirm-session-override`);
  });

  it("refreshToken stores the token", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(200, { token: "t3", expiresAt: "x" }));

    await expect(authService.refreshToken()).resolves.toEqual({ token: "t3" });

    expect(store.get("auth-token")).toBe("t3");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE}/auth/refresh`);
    expect(init.credentials).toBe("include");
  });

  it("refreshToken shares the in-flight automatic refresh", async () => {
    store.set("auth-token", "old");
    fetchMock.mockImplementation((url: string, init: RequestInit) => {
      if (url === `${BASE}/auth/refresh`) {
        return Promise.resolve(jsonResponse(200, { token: "t4", expiresAt: "x" }));
      }
      const auth = (init.headers as Record<string, string>).Authorization;
      return Promise.resolve(
        auth === "Bearer t4"
          ? jsonResponse(200, {})
          : jsonResponse(401, { code: "UNAUTHENTICATED" }),
      );
    });

    await Promise.all([apiClient.get("/properties"), authService.refreshToken()]);

    expect(fetchMock.mock.calls.filter(([url]) => url === `${BASE}/auth/refresh`)).toHaveLength(1);
  });

  it("refreshToken throws and clears the token when the refresh fails", async () => {
    store.set("auth-token", "old");
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { code: "UNAUTHENTICATED" }));

    await expect(authService.refreshToken()).rejects.toMatchObject({ status: 401 });
    expect(store.has("auth-token")).toBe(false);
  });

  it("refreshToken does not raise the terminated overlay for a cookie whose session ended", async () => {
    const terminated = vi.fn();
    const off = onSessionTerminated(terminated);
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { message: "SESSION_TERMINATED" }));

    await expect(authService.refreshToken()).rejects.toMatchObject({ status: 401 });

    off();
    expect(terminated).not.toHaveBeenCalled();
  });

  it("logout calls POST /auth/logout and clears the token", async () => {
    store.set("auth-token", "t1");
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    await authService.logout();

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE}/auth/logout`);
    expect(init.method).toBe("POST");
    expect(store.has("auth-token")).toBe(false);
  });

  it("logout clears the token even when the API call fails", async () => {
    store.set("auth-token", "t1");
    fetchMock.mockRejectedValueOnce(new TypeError("network down"));

    await expect(authService.logout()).resolves.toBeUndefined();
    expect(store.has("auth-token")).toBe(false);
  });

  it("logout refreshes an expired access token once so the server session really ends", async () => {
    store.set("auth-token", "expired");
    fetchMock
      .mockResolvedValueOnce(jsonResponse(401, { code: "UNAUTHENTICATED" }))
      .mockResolvedValueOnce(jsonResponse(200, { token: "fresh", expiresAt: "x" }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    await authService.logout();

    const urls = fetchMock.mock.calls.map(([url]) => url);
    expect(urls).toEqual([`${BASE}/auth/logout`, `${BASE}/auth/refresh`, `${BASE}/auth/logout`]);
    const retryHeaders = (fetchMock.mock.calls[2][1] as RequestInit).headers as Record<
      string,
      string
    >;
    expect(retryHeaders.Authorization).toBe("Bearer fresh");
    expect(store.has("auth-token")).toBe(false);
  });

  it("logout does not raise the terminated overlay when the session was already terminated", async () => {
    const terminated = vi.fn();
    const off = onSessionTerminated(terminated);
    store.set("auth-token", "expired");
    fetchMock
      .mockResolvedValueOnce(jsonResponse(401, { code: "UNAUTHENTICATED" }))
      .mockResolvedValueOnce(jsonResponse(401, { message: "SESSION_TERMINATED" }));

    await expect(authService.logout()).resolves.toBeUndefined();

    off();
    expect(terminated).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(store.has("auth-token")).toBe(false);
  });

  it("me calls GET /auth/me", async () => {
    store.set("auth-token", "t1");
    const me = { user: { id: "u1" }, organization: null };
    fetchMock.mockResolvedValueOnce(jsonResponse(200, me));

    await expect(authService.me()).resolves.toEqual(me);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${BASE}/auth/me`);
    expect(init.method).toBeUndefined();
  });
});
