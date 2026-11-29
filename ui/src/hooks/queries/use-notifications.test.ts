import { describe, expect, it } from "vitest";
import { nextNotificationsPage } from "@/hooks/queries/use-notifications";

const page = (p: number, total: number) => ({
  data: [],
  meta: { page: p, limit: 10, total, unread: 0 },
});

describe("nextNotificationsPage", () => {
  it("returns the next page while rows remain", () => {
    expect(nextNotificationsPage(page(1, 20))).toBe(2);
    expect(nextNotificationsPage(page(1, 11))).toBe(2);
  });

  it("stops once every row is loaded", () => {
    expect(nextNotificationsPage(page(2, 20))).toBeUndefined();
    expect(nextNotificationsPage(page(1, 0))).toBeUndefined();
  });
});
