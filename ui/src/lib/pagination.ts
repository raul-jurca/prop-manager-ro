// Shared paging helpers for `{ data, meta: { total, page, limit } }` list endpoints.

export interface PageMeta {
  total: number;
  page: number;
  limit: number;
}

/** Next page number for `useInfiniteQuery`, or `undefined` once every row is loaded. */
export function nextPage(last: { meta: PageMeta }): number | undefined {
  const { page, limit, total } = last.meta;
  return page * limit < total ? page + 1 : undefined;
}

/** One page of `rows` (mock services), with the `meta` the API would send. */
export function paginate<T>(rows: T[], page: number, limit: number): { data: T[]; meta: PageMeta } {
  return {
    data: rows.slice((page - 1) * limit, page * limit),
    meta: { total: rows.length, page, limit },
  };
}

/** `?a=1&b=x` from the defined, non-empty params (in insertion order), or `""`. */
export function toQueryString(params: Record<string, string | number | undefined>): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") qs.set(key, String(value));
  }
  const s = qs.toString();
  return s ? `?${s}` : "";
}
