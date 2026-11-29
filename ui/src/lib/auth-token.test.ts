import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearAuthToken, onAuthTokenChange, readTokenClaims, setAuthToken } from "@/lib/auth-token";

function base64url(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function jwt(payload: unknown): string {
  return `${base64url({ alg: "HS256", typ: "JWT" })}.${base64url(payload)}.signature`;
}

type StorageListener = (event: { key: string | null }) => void;

describe("onAuthTokenChange", () => {
  let store: Map<string, string>;
  let storageListeners: Set<StorageListener>;
  const cleanups: Array<() => void> = [];

  beforeEach(() => {
    store = new Map();
    storageListeners = new Set();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => void store.set(key, value),
        removeItem: (key: string) => void store.delete(key),
      },
      addEventListener: (type: string, cb: StorageListener) => {
        if (type === "storage") storageListeners.add(cb);
      },
      removeEventListener: (type: string, cb: StorageListener) => {
        if (type === "storage") storageListeners.delete(cb);
      },
    });
  });

  afterEach(() => {
    cleanups.splice(0).forEach((fn) => fn());
  });

  function subscribe() {
    const cb = vi.fn();
    cleanups.push(onAuthTokenChange(cb));
    return cb;
  }

  it("fires once with the new token on set and with null on clear", () => {
    const cb = subscribe();

    setAuthToken("t1");
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb).toHaveBeenLastCalledWith("t1");

    clearAuthToken();
    expect(cb).toHaveBeenCalledTimes(2);
    expect(cb).toHaveBeenLastCalledWith(null);
  });

  it("fires on a storage event for the token key (another tab) only", () => {
    const cb = subscribe();
    store.set("auth-token", "from-other-tab");

    storageListeners.forEach((l) => l({ key: "app-language" }));
    expect(cb).not.toHaveBeenCalled();

    storageListeners.forEach((l) => l({ key: "auth-token" }));
    expect(cb).toHaveBeenCalledExactlyOnceWith("from-other-tab");
  });

  it("stops firing and detaches the storage listener after unsubscribe", () => {
    const cb = vi.fn();
    const off = onAuthTokenChange(cb);
    expect(storageListeners.size).toBe(1);

    off();
    setAuthToken("t2");

    expect(cb).not.toHaveBeenCalled();
    expect(storageListeners.size).toBe(0);
  });
});

describe("readTokenClaims", () => {
  it("decodes the access-token payload", () => {
    const token = jwt({
      sub: "u1",
      email: "a@b.ro",
      role: "AGENT",
      organization_id: "org-1",
      sid: "s1",
      type: "access",
      iat: 1,
      exp: 2,
    });

    expect(readTokenClaims(token)).toEqual({
      sub: "u1",
      sid: "s1",
      role: "AGENT",
      organization_id: "org-1",
    });
  });

  it("decodes UTF-8 and a null organization", () => {
    const token = jwt({ sub: "ș", sid: "s1", role: "SYSTEM_ADMINISTRATOR", organization_id: null });
    expect(readTokenClaims(token)).toMatchObject({ sub: "ș", organization_id: null });
  });

  it.each([
    null,
    "",
    "garbage",
    "a.b.c",
    `x.${base64url({ sub: "u1" })}.y`,
    `x.${base64url(42)}.y`,
  ])("returns null for %s", (token) => {
    expect(readTokenClaims(token)).toBeNull();
  });
});
