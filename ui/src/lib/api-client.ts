import { clearAuthToken, getAuthToken, isSignedOut, setAuthToken } from "@/lib/auth-token";
import { emitSessionTerminated, emitUnauthenticated } from "@/lib/session-events";

const BASE_URL =
  (import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:7003/api";

const SESSION_TERMINATED = "SESSION_TERMINATED";

export class ApiError extends Error {
  readonly code?: string;
  readonly body?: unknown;

  constructor(
    public status: number,
    message: string,
    opts: { code?: string; body?: unknown } = {},
  ) {
    super(message);
    this.name = "ApiError";
    this.code = opts.code;
    this.body = opts.body;
  }
}

// Auth endpoints never trigger the refresh-and-retry flow: they either establish
// a session themselves or would recurse into the refresh call.
const NO_REFRESH_ENDPOINTS = [
  "/auth/login",
  "/auth/refresh",
  "/auth/confirm-session-override",
  "/auth/logout",
];

function isRefreshExcluded(endpoint: string): boolean {
  const path = endpoint.split("?")[0];
  return NO_REFRESH_ENDPOINTS.includes(path) || path.startsWith("/auth/reset-password");
}

function send(endpoint: string, options: RequestInit, token: string | null): Promise<Response> {
  const orgId =
    typeof window !== "undefined" ? (window.localStorage.getItem("demo-org-id") ?? "") : "";

  return fetch(`${BASE_URL}${endpoint}`, {
    ...options,
    // Sends the httpOnly refresh_token cookie (path /api/auth) cross-origin.
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(orgId ? { "X-Organization-Id": orgId } : {}),
      ...options.headers,
    },
  });
}

function readString(body: unknown, key: "message" | "code"): string | undefined {
  if (typeof body !== "object" || body === null) return undefined;
  const value = (body as Record<string, unknown>)[key];
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.join(", ");
  return undefined;
}

const REFRESH_LOCK = "pms-auth-refresh";

let refreshInFlight: Promise<string | null> | null = null;

async function postRefresh(staleToken: string | null): Promise<string | null> {
  // Another tab (or an earlier refresh in this tab) already rotated the token:
  // reuse it instead of replaying the rotated refresh cookie, which the API
  // treats as token theft and answers by revoking every session.
  const current = getAuthToken();
  if (current && current !== staleToken) return current;
  // Signed out (explicitly, or the session was terminated): the refresh cookie is
  // dead, and replaying a revoked one makes the API revoke every session.
  if (isSignedOut()) return failRefresh(staleToken);
  try {
    const response = await fetch(`${BASE_URL}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    if (response.ok) {
      const data = (await response.json()) as { token?: unknown };
      if (typeof data.token === "string" && data.token) {
        setAuthToken(data.token);
        return data.token;
      }
    }
  } catch {
    // network/parse failure ⇒ treated as a failed refresh
  }
  return failRefresh(staleToken);
}

function failRefresh(staleToken: string | null): string | null {
  // A sign-in stored a new token while the refresh was in flight: keep that session.
  const current = getAuthToken();
  if (current && current !== staleToken) return current;
  clearAuthToken();
  emitUnauthenticated();
  return null;
}

/**
 * Single-flight refresh: concurrent 401s share one `POST /auth/refresh`, and a
 * Web Lock (when available) serialises refreshes across tabs. Uses raw fetch
 * (never `request`) so it cannot recurse. Resolves to the new access token, or
 * `null` after clearing the token and firing `emitUnauthenticated()` once.
 *
 * @param staleToken the token the failed request was sent with; if the stored
 *   token differs by the time the refresh runs, that newer token is returned.
 */
export function refreshAccessToken(
  staleToken: string | null = getAuthToken(),
): Promise<string | null> {
  if (!refreshInFlight) {
    const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
    const run = locks
      ? // request() resolves with the callback's own promise; then() flattens the type.
        locks.request(REFRESH_LOCK, () => postRefresh(staleToken)).then((result) => result)
      : postRefresh(staleToken);
    refreshInFlight = run.finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

async function request<T>(
  endpoint: string,
  options: RequestInit = {},
  retried = false,
): Promise<T> {
  const sentToken = getAuthToken();
  const response = await send(endpoint, options, sentToken);

  if (response.ok) {
    // 204 No Content
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  const body: unknown = await response.json().catch(() => undefined);
  const message = readString(body, "message") ?? "Request failed";

  if (response.status === 401) {
    const authEndpoint = isRefreshExcluded(endpoint);
    if (message === SESSION_TERMINATED) {
      clearAuthToken();
      // Auth endpoints (e.g. a deliberate logout) must not raise the
      // "terminated elsewhere" overlay.
      if (!authEndpoint) emitSessionTerminated();
      throw new ApiError(401, SESSION_TERMINATED, { code: SESSION_TERMINATED, body });
    }
    if (!retried && !authEndpoint && (await refreshAccessToken(sentToken))) {
      return request<T>(endpoint, options, true);
    }
  }

  throw new ApiError(response.status, message, { code: readString(body, "code"), body });
}

export const apiClient = {
  get: <T>(url: string) => request<T>(url),
  post: <T>(url: string, body: unknown) =>
    request<T>(url, { method: "POST", body: JSON.stringify(body) }),
  put: <T>(url: string, body: unknown) =>
    request<T>(url, { method: "PUT", body: JSON.stringify(body) }),
  patch: <T>(url: string, body: unknown) =>
    request<T>(url, { method: "PATCH", body: JSON.stringify(body) }),
  delete: <T = void>(url: string) => request<T>(url, { method: "DELETE" }),
};
