import { ApiError } from "@/lib/api-client";

/** Retries a failed query up to this many times. */
export const MAX_QUERY_RETRIES = 3;

/**
 * Default TanStack Query `retry` policy: a 4xx `ApiError` (not found, forbidden,
 * validation …) will not change on retry, so it fails at once and the screen can
 * show its not-found / error state; network errors and 5xx are retried.
 */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
  return failureCount < MAX_QUERY_RETRIES;
}

/** An `onRetry` handler that refetches only the queries that failed. */
export function retryFailed(
  ...queries: Array<{ isError: boolean; refetch: () => unknown }>
): () => void {
  return () => {
    for (const q of queries) if (q.isError) void q.refetch();
  };
}
