import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiClient, refreshAccessToken, wsOrigin } from "@/lib/api-client";
import { onSessionTerminated, onUnauthenticated } from "@/lib/session-events";
import { jsonResponse, stubLocalStorage } from "@/test/memory-storage";

const BASE = "http://localhost:7003/api";

function call(fetchMock: ReturnType<typeof vi.fn>, index: number) {
  const [url, init] = fetchMock.mock.calls[index] as [string, RequestInit];
  return { url, init, headers: init.headers as Record<string, string> };
}

function refreshCalls(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls.filter(([url]) => url === `${BASE}/auth/refresh`);
}

describe("apiClient", () => {
  let store: Map<string, string>;
  let fetchMock: ReturnType<typeof vi.fn>;
  const cleanups: Array<() => void> = [];

  beforeEach(() => {
    store = stubLocalStorage({ "auth-token": "old-token" });
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    cleanups.splice(0).forEach((fn) => fn());
  });

  it("sends credentials: include and the Bearer token on every request", async () => {
    fetchMock.mockImplementation(() => Promise.resolve(jsonResponse(200, { ok: true })));

    await apiClient.get("/properties");
    await apiClient.post("/properties", { name: "x" });

    for (const i of [0, 1]) {
      const { init, headers } = call(fetchMock, i);
      expect(init.credentials).toBe("include");
      expect(headers.Authorization).toBe("Bearer old-token");
    }
    expect(call(fetchMock, 0).url).toBe(`${BASE}/properties`);
  });

  it("omits the Authorization header when no token is stored", async () => {
    store.clear();
    fetchMock.mockResolvedValueOnce(jsonResponse(200, {}));

    await apiClient.get("/properties");

    expect(call(fetchMock, 0).headers.Authorization).toBeUndefined();
  });

  it("refreshes once on 401 UNAUTHENTICATED, retries once and returns the result", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(401, { statusCode: 401, code: "UNAUTHENTICATED" }))
      .mockResolvedValueOnce(jsonResponse(200, { token: "new-token", expiresAt: "x" }))
      .mockResolvedValueOnce(jsonResponse(200, { id: "p1" }));

    const result = await apiClient.get<{ id: string }>("/properties/p1");

    expect(result).toEqual({ id: "p1" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    const refresh = call(fetchMock, 1);
    expect(refresh.url).toBe(`${BASE}/auth/refresh`);
    expect(refresh.init.method).toBe("POST");
    expect(refresh.init.credentials).toBe("include");
    expect(call(fetchMock, 2).url).toBe(`${BASE}/properties/p1`);
    expect(call(fetchMock, 2).headers.Authorization).toBe("Bearer new-token");
    expect(store.get("auth-token")).toBe("new-token");
  });

  it("shares a single refresh between concurrent 401s", async () => {
    let releaseRefresh: (r: Response) => void = () => {};
    fetchMock.mockImplementation((url: string, init: RequestInit) => {
      if (url === `${BASE}/auth/refresh`) {
        return new Promise<Response>((resolve) => (releaseRefresh = resolve));
      }
      const auth = (init.headers as Record<string, string>).Authorization;
      return Promise.resolve(
        auth === "Bearer new-token"
          ? jsonResponse(200, { url })
          : jsonResponse(401, { code: "UNAUTHENTICATED" }),
      );
    });

    const a = apiClient.get("/a");
    const b = apiClient.get("/b");
    await vi.waitFor(() => expect(refreshCalls(fetchMock)).toHaveLength(1));
    releaseRefresh(jsonResponse(200, { token: "new-token", expiresAt: "x" }));

    await expect(Promise.all([a, b])).resolves.toEqual([
      { url: `${BASE}/a` },
      { url: `${BASE}/b` },
    ]);
    expect(refreshCalls(fetchMock)).toHaveLength(1);
  });

  it("clears the token, notifies onUnauthenticated and throws 401 when refresh fails", async () => {
    const listener = vi.fn();
    cleanups.push(onUnauthenticated(listener));
    fetchMock
      .mockResolvedValueOnce(jsonResponse(401, { code: "UNAUTHENTICATED", message: "expired" }))
      .mockResolvedValueOnce(jsonResponse(401, { code: "UNAUTHENTICATED" }));

    const error = await apiClient.get("/properties").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(401);
    expect((error as ApiError).code).toBe("UNAUTHENTICATED");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.has("auth-token")).toBe(false);
  });

  it("raises the terminated overlay (not unauthenticated) when refresh answers SESSION_TERMINATED", async () => {
    const terminated = vi.fn();
    const unauthenticated = vi.fn();
    cleanups.push(onSessionTerminated(terminated), onUnauthenticated(unauthenticated));
    fetchMock
      .mockResolvedValueOnce(jsonResponse(401, { code: "UNAUTHENTICATED", message: "expired" }))
      .mockResolvedValueOnce(jsonResponse(401, { message: "SESSION_TERMINATED" }));

    await expect(apiClient.get("/properties")).rejects.toMatchObject({
      status: 401,
      code: "SESSION_TERMINATED",
    });

    expect(refreshCalls(fetchMock)).toHaveLength(1);
    expect(terminated).toHaveBeenCalledTimes(1);
    expect(unauthenticated).not.toHaveBeenCalled();
    expect(store.has("auth-token")).toBe(false);
  });

  it("treats a SESSION_TERMINATED refresh as a plain failure when notifyTerminated is false", async () => {
    const terminated = vi.fn();
    const unauthenticated = vi.fn();
    cleanups.push(onSessionTerminated(terminated), onUnauthenticated(unauthenticated));
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { message: "SESSION_TERMINATED" }));

    await expect(refreshAccessToken("old-token", false)).resolves.toBeNull();

    expect(terminated).not.toHaveBeenCalled();
    expect(unauthenticated).toHaveBeenCalledTimes(1);
    expect(store.has("auth-token")).toBe(false);
  });

  it("raises the overlay when a request joins a silent refresh that answers SESSION_TERMINATED", async () => {
    const terminated = vi.fn();
    cleanups.push(onSessionTerminated(terminated));
    let releaseRefresh: (r: Response) => void = () => {};
    fetchMock.mockImplementation((url: string) =>
      url === `${BASE}/auth/refresh`
        ? new Promise<Response>((resolve) => (releaseRefresh = resolve))
        : Promise.resolve(jsonResponse(401, { code: "UNAUTHENTICATED" })),
    );

    const silent = refreshAccessToken("old-token", false);
    const query = apiClient.get("/properties").catch((e: unknown) => e);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    releaseRefresh(jsonResponse(401, { message: "SESSION_TERMINATED" }));

    await expect(silent).resolves.toBeNull();
    expect(await query).toMatchObject({ code: "SESSION_TERMINATED" });
    expect(refreshCalls(fetchMock)).toHaveLength(1);
    expect(terminated).toHaveBeenCalledTimes(1);
  });

  it("keeps the session when the refresh request itself fails (network error / aborted)", async () => {
    const unauthenticated = vi.fn();
    cleanups.push(onUnauthenticated(unauthenticated));
    fetchMock
      .mockResolvedValueOnce(jsonResponse(401, { code: "UNAUTHENTICATED" }))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));

    await expect(apiClient.get("/properties")).rejects.toMatchObject({
      status: 401,
      code: "UNAUTHENTICATED",
    });

    expect(unauthenticated).not.toHaveBeenCalled();
    expect(store.get("auth-token")).toBe("old-token");
    expect(store.has("pms.signedOut")).toBe(false);
  });

  it("does not replay the refresh cookie once signed out (terminated or logged out)", async () => {
    const listener = vi.fn();
    cleanups.push(onUnauthenticated(listener));
    store.set("pms.signedOut", "true");
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { code: "UNAUTHENTICATED" }));

    await expect(apiClient.get("/properties")).rejects.toMatchObject({ status: 401 });
    expect(refreshCalls(fetchMock)).toHaveLength(0);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(store.has("auth-token")).toBe(false);
  });

  it("keeps a token stored by a sign-in that finished while a refresh was failing", async () => {
    const listener = vi.fn();
    cleanups.push(onUnauthenticated(listener));
    store.delete("auth-token");
    fetchMock.mockImplementationOnce(() => {
      // A login completes while the refresh request is in flight.
      store.set("auth-token", "login-token");
      return Promise.resolve(jsonResponse(401, { code: "UNAUTHENTICATED" }));
    });

    await expect(refreshAccessToken(null)).resolves.toBe("login-token");
    expect(store.get("auth-token")).toBe("login-token");
    expect(listener).not.toHaveBeenCalled();
  });

  it("does not refresh again when the retried request is still 401", async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(401, { code: "UNAUTHENTICATED" }))
      .mockResolvedValueOnce(jsonResponse(200, { token: "new-token", expiresAt: "x" }))
      .mockResolvedValueOnce(jsonResponse(401, { code: "UNAUTHENTICATED" }));

    await expect(apiClient.get("/properties")).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(refreshCalls(fetchMock)).toHaveLength(1);
  });

  it("retries without refreshing when the token already changed (e.g. another tab refreshed)", async () => {
    fetchMock.mockImplementation((url: string, init: RequestInit) => {
      const auth = (init.headers as Record<string, string>).Authorization;
      if (auth === "Bearer old-token") {
        // While this request was in flight another tab stored a fresh token.
        store.set("auth-token", "other-tab-token");
        return Promise.resolve(jsonResponse(401, { code: "UNAUTHENTICATED" }));
      }
      return Promise.resolve(jsonResponse(200, { url, auth }));
    });

    await expect(apiClient.get("/properties")).resolves.toEqual({
      url: `${BASE}/properties`,
      auth: "Bearer other-tab-token",
    });
    expect(refreshCalls(fetchMock)).toHaveLength(0);
  });

  it("does not raise the terminated overlay for SESSION_TERMINATED on /auth/logout", async () => {
    const terminated = vi.fn();
    cleanups.push(onSessionTerminated(terminated));
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { message: "SESSION_TERMINATED" }));

    await expect(apiClient.post("/auth/logout", {})).rejects.toMatchObject({
      code: "SESSION_TERMINATED",
    });
    expect(terminated).not.toHaveBeenCalled();
    expect(store.has("auth-token")).toBe(false);
  });

  it("handles 401 SESSION_TERMINATED without refreshing", async () => {
    const terminated = vi.fn();
    const unauthenticated = vi.fn();
    cleanups.push(onSessionTerminated(terminated), onUnauthenticated(unauthenticated));
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { message: "SESSION_TERMINATED" }));

    const error = await apiClient.get("/properties").catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe("SESSION_TERMINATED");
    expect((error as ApiError).status).toBe(401);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(terminated).toHaveBeenCalledTimes(1);
    expect(unauthenticated).not.toHaveBeenCalled();
    expect(store.has("auth-token")).toBe(false);
  });

  it.each([
    "/auth/login",
    "/auth/refresh",
    "/auth/confirm-session-override",
    "/auth/logout",
    "/auth/reset-password",
    "/auth/reset-password/confirm",
  ])("does not refresh on a 401 from %s", async (endpoint) => {
    fetchMock.mockResolvedValueOnce(jsonResponse(401, { code: "UNAUTHENTICATED" }));

    await expect(apiClient.post(endpoint, {})).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store.get("auth-token")).toBe("old-token");
  });

  it("exposes the parsed JSON body on ApiError", async () => {
    const body = { code: "ACTIVE_SESSION_EXISTS", confirmToken: "c1", existingSession: {} };
    fetchMock.mockResolvedValueOnce(jsonResponse(409, body));

    const error = await apiClient.post("/auth/login", {}).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(409);
    expect((error as ApiError).code).toBe("ACTIVE_SESSION_EXISTS");
    expect((error as ApiError).body).toEqual(body);
  });

  it("returns undefined for 204 responses", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    await expect(apiClient.delete("/properties/p1")).resolves.toBeUndefined();
  });
});

describe("wsOrigin", () => {
  it("strips the /api path from the configured API URL", () => {
    expect(wsOrigin()).toBe("http://localhost:7003");
    expect(wsOrigin("https://api.example.ro:8443/api/v1")).toBe("https://api.example.ro:8443");
  });

  it("resolves a relative API URL against the page origin", () => {
    expect(wsOrigin("/api", "https://app.example.ro")).toBe("https://app.example.ro");
  });
});
