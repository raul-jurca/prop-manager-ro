import { describe, expect, it } from "vitest";
import { nextPage, paginate, toQueryString } from "@/lib/pagination";

const page = (p: number, total: number) => ({ meta: { page: p, limit: 50, total } });

describe("pagination", () => {
  it("nextPage returns the next page while rows remain, else undefined", () => {
    expect(nextPage(page(1, 51))).toBe(2);
    expect(nextPage(page(2, 120))).toBe(3);
    expect(nextPage(page(1, 50))).toBeUndefined();
    expect(nextPage(page(1, 0))).toBeUndefined();
  });

  it("paginate slices one page and reports the total", () => {
    expect(paginate([1, 2, 3, 4, 5], 2, 2)).toEqual({
      data: [3, 4],
      meta: { total: 5, page: 2, limit: 2 },
    });
    expect(paginate([1], 3, 2).data).toEqual([]);
  });

  it("toQueryString drops undefined / empty values", () => {
    expect(toQueryString({})).toBe("");
    expect(toQueryString({ a: "x y", b: undefined, c: "", d: 2 })).toBe("?a=x+y&d=2");
  });
});
