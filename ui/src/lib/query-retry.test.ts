import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api-client";
import { MAX_QUERY_RETRIES, shouldRetryQuery } from "@/lib/query-retry";

describe("shouldRetryQuery", () => {
  it("never retries a 4xx ApiError", () => {
    expect(shouldRetryQuery(0, new ApiError(404, "Listing not found"))).toBe(false);
    expect(shouldRetryQuery(0, new ApiError(403, "Forbidden"))).toBe(false);
  });

  it("retries a 5xx ApiError or a network error up to the limit", () => {
    expect(shouldRetryQuery(0, new ApiError(503, "Unavailable"))).toBe(true);
    expect(shouldRetryQuery(MAX_QUERY_RETRIES - 1, new TypeError("fetch failed"))).toBe(true);
    expect(shouldRetryQuery(MAX_QUERY_RETRIES, new TypeError("fetch failed"))).toBe(false);
  });
});
