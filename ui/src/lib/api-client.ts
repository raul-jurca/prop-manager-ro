import { clearAuthToken, getAuthToken, isSignedOut, setAuthToken } from "@/lib/auth-token";
import { emitSessionTerminated, emitUnauthenticated } from "@/lib/session-events";

const BASE_URL =
  (import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:7003/api";

const SESSION_TERMINATED = "SESSION_TERMINATED";

/**
 * Origin of the API server (`http://localhost:7003/api` → `http://localhost:7003`), for the `/ws`
 * socket. A relative `VITE_API_URL` (same-origin proxy, e.g. `/api`) resolves against `pageOrigin`.
 */
export function wsOrigin(
  baseUrl: string = BASE_URL,
  pageOrigin: string | undefined = typeof window !== "undefined"
    ? window.location?.origin
    : undefined,
): string {
  return new URL(baseUrl, pageOrigin).origin;
}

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
  return fetch(`${BASE_URL}${endpoint}`, {
    ...options,
    // Sends the httpOnly refresh_token cookie (path /api/auth) cross-origin.
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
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

interface RefreshOutcome {
  token: string | null;
  /** The API answered `401 SESSION_TERMINATED`: the cookie's session was ended on purpose. */
  terminated: boolean;
}

let refreshInFlight: Promise<RefreshOutcome> | null = null;
// Whether any caller sharing the in-flight refresh is inside a live session and
// wants a terminated session reported as such (overlay) rather than a plain failure.
let refreshNotifiesTerminated = false;

async function postRefresh(staleToken: string | null): Promise<RefreshOutcome> {
  // Another tab (or an earlier refresh in this tab) already rotated the token:
  // reuse it instead of replaying the rotated refresh cookie, which the API
  // treats as token theft and answers by revoking every session.
  const current = getAuthToken();
  if (current && current !== staleToken) return { token: current, terminated: false };
  // Signed out (explicitly, or the session was terminated): the refresh cookie is
  // dead — no point replaying it.
  if (isSignedOut()) return failRefresh(staleToken, false);
  let response: Response;
  try {
    response = await fetch(`${BASE_URL}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
  } catch {
    // Network failure or aborted request (e.g. the page reloaded mid-refresh):
    // nothing says the session is dead, so keep it — signing out here would make
    // the next page load skip the cookie restore.
    return { token: null, terminated: false };
  }
  if (response.ok) {
    const data = (await response.json().catch(() => ({}))) as { token?: unknown };
    if (typeof data.token === "string" && data.token) {
      setAuthToken(data.token);
      return { token: data.token, terminated: false };
    }
    return failRefresh(staleToken, false);
  }
  // The session was ended on purpose (signed in elsewhere, password reset):
  // the API answers 401 SESSION_TERMINATED instead of UNAUTHENTICATED.
  const body: unknown = await response.json().catch(() => undefined);
  return failRefresh(staleToken, readString(body, "message") === SESSION_TERMINATED);
}

function failRefresh(staleToken: string | null, terminated: boolean): RefreshOutcome {
  // A sign-in stored a new token while the refresh was in flight: keep that session.
  const current = getAuthToken();
  if (current && current !== staleToken) return { token: current, terminated: false };
  clearAuthToken();
  if (terminated && refreshNotifiesTerminated) emitSessionTerminated();
  else emitUnauthenticated();
  return { token: null, terminated };
}

function runRefresh(staleToken: string | null, notifyTerminated: boolean): Promise<RefreshOutcome> {
  if (refreshInFlight) {
    // Joining callers can only widen the notification, never silence it.
    if (notifyTerminated) refreshNotifiesTerminated = true;
    return refreshInFlight;
  }
  refreshNotifiesTerminated = notifyTerminated;
  const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
  const run = locks
    ? // request() resolves with the callback's own promise; then() flattens the type.
      locks.request(REFRESH_LOCK, () => postRefresh(staleToken)).then((result) => result)
    : postRefresh(staleToken);
  refreshInFlight = run.finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

/**
 * Single-flight refresh: concurrent 401s share one `POST /auth/refresh`, and a
 * Web Lock (when available) serialises refreshes across tabs. Uses raw fetch
 * (never `request`) so it cannot recurse. Resolves to the new access token, or
 * `null` after clearing the token and firing `emitUnauthenticated()` once — or
 * `emitSessionTerminated()` when the API reports the session was terminated.
 *
 * @param staleToken the token the failed request was sent with; if the stored
 *   token differs by the time the refresh runs, that newer token is returned.
 * @param notifyTerminated false when the caller is not inside a live session
 *   (deliberate logout, page-load restore), so a terminated session is reported
 *   as a plain failure instead of raising the "signed in elsewhere" overlay —
 *   unless another caller sharing the same refresh asked for the overlay.
 */
export async function refreshAccessToken(
  staleToken: string | null = getAuthToken(),
  notifyTerminated = true,
): Promise<string | null> {
  return (await runRefresh(staleToken, notifyTerminated)).token;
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
    if (!retried && !authEndpoint) {
      const refreshed = await runRefresh(sentToken, true);
      if (refreshed.token) return request<T>(endpoint, options, true);
      if (refreshed.terminated) {
        throw new ApiError(401, SESSION_TERMINATED, { code: SESSION_TERMINATED, body });
      }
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
