// Test helper: a minimal in-memory `window.localStorage` for the node test env.
import { vi } from "vitest";

export function stubLocalStorage(initial: Record<string, string> = {}): Map<string, string> {
  const store = new Map(Object.entries(initial));
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    },
  });
  return store;
}

export function jsonResponse(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** URL, method and parsed JSON body of the `i`-th call (default: last) to a stubbed `fetch`. */
export function fetchCall(
  fetchMock: ReturnType<typeof vi.fn>,
  i = -1,
): { url: string; method: string; body: unknown } {
  const [url, init] = fetchMock.mock.calls.at(i) as [string, RequestInit];
  return {
    url,
    method: init.method ?? "GET",
    body: init.body ? JSON.parse(init.body as string) : undefined,
  };
}
