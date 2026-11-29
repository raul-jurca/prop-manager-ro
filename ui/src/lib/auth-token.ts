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

export const getAuthToken = (): string | null => read(AUTH_TOKEN_KEY);
export const setAuthToken = (token: string): void => write(AUTH_TOKEN_KEY, token);
export const clearAuthToken = (): void => remove(AUTH_TOKEN_KEY);

export const isSignedOut = (): boolean => read(SIGNED_OUT_KEY) === "true";
export const markSignedOut = (): void => write(SIGNED_OUT_KEY, "true");
export const clearSignedOut = (): void => remove(SIGNED_OUT_KEY);
