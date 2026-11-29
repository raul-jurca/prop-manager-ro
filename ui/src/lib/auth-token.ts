// Owns the auth-related localStorage keys. SSR-safe: every accessor is a no-op
// on the server, and storage errors (private mode, disabled storage) are ignored.
export const AUTH_TOKEN_KEY = "auth-token";
// Set on an explicit sign-out (or a terminated session) so the next page load
// does not try to revive the session through the refresh cookie.
export const SIGNED_OUT_KEY = "pms.signedOut";

function read(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage write errors
  }
}

function remove(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore storage removal errors
  }
}

type TokenListener = (token: string | null) => void;
const tokenListeners = new Set<TokenListener>();

function notifyTokenChange(token: string | null): void {
  tokenListeners.forEach((cb) => {
    try {
      cb(token);
    } catch {
      // ignore listener errors
    }
  });
}

function onStorage(event: StorageEvent): void {
  // `key === null` means another tab cleared the whole storage.
  if (event.key === AUTH_TOKEN_KEY || event.key === null) notifyTokenChange(getAuthToken());
}

/**
 * Subscribes to access-token changes: `setAuthToken` / `clearAuthToken` in this
 * tab, and (through the `storage` event) a rotation or sign-out in another tab.
 * The callback receives the new token, or `null` when it was cleared. Returns the
 * unsubscribe function. The `storage` listener is attached lazily, so importing
 * this module never touches `window` (SSR-safe).
 */
export function onAuthTokenChange(cb: TokenListener): () => void {
  if (tokenListeners.size === 0 && typeof window !== "undefined") {
    window.addEventListener?.("storage", onStorage);
  }
  tokenListeners.add(cb);
  return () => {
    if (!tokenListeners.delete(cb) || tokenListeners.size > 0) return;
    if (typeof window !== "undefined") window.removeEventListener?.("storage", onStorage);
  };
}

export const getAuthToken = (): string | null => read(AUTH_TOKEN_KEY);
export function setAuthToken(token: string): void {
  write(AUTH_TOKEN_KEY, token);
  notifyTokenChange(token);
}
export function clearAuthToken(): void {
  remove(AUTH_TOKEN_KEY);
  notifyTokenChange(null);
}

/** The access-token claims the UI reads (no signature check — display / routing only). */
export interface AccessTokenClaims {
  sub: string;
  sid: string;
  role: string;
  organization_id: string | null;
}

function decodeBase64Url(segment: string): string {
  const base64 = segment.replace(/-/g, "+").replace(/_/g, "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** Decodes a JWT's payload without verifying it; `null` for anything malformed. */
export function readTokenClaims(token: string | null | undefined): AccessTokenClaims | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const payload: unknown = JSON.parse(decodeBase64Url(parts[1]));
    if (typeof payload !== "object" || payload === null) return null;
    const { sub, sid, role, organization_id } = payload as Record<string, unknown>;
    if (typeof sub !== "string" || typeof sid !== "string" || typeof role !== "string") {
      return null;
    }
    return {
      sub,
      sid,
      role,
      organization_id: typeof organization_id === "string" ? organization_id : null,
    };
  } catch {
    return null;
  }
}

export const isSignedOut = (): boolean => read(SIGNED_OUT_KEY) === "true";
export const markSignedOut = (): void => write(SIGNED_OUT_KEY, "true");
export const clearSignedOut = (): void => remove(SIGNED_OUT_KEY);
