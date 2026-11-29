import { describe, expect, it } from "vitest";
import { flattenThreadMessages } from "@/hooks/queries/use-messages";
import type { Message } from "@/types/message.types";

const msg = (id: string, minute: number) =>
  ({ id, created_at: `2026-11-29T10:${String(minute).padStart(2, "0")}:00.000Z` }) as Message;

const page = (data: Message[]) => ({ data, meta: { total: 0, page: 1, limit: 2 } });

describe("flattenThreadMessages", () => {
  it("returns the loaded pages oldest first", () => {
    expect(
      flattenThreadMessages([
        page([msg("m4", 4), msg("m3", 3)]),
        page([msg("m2", 2), msg("m1", 1)]),
      ]).map((m) => m.id),
    ).toEqual(["m1", "m2", "m3", "m4"]);
  });

  it("drops the row repeated when a new message shifted the offset between page loads", () => {
    // Page 1 loaded [m4, m3]; m5 arrived; page 2 (offset 2) now starts at m3 again.
    expect(
      flattenThreadMessages([
        page([msg("m4", 4), msg("m3", 3)]),
        page([msg("m3", 3), msg("m2", 2)]),
      ]).map((m) => m.id),
    ).toEqual(["m2", "m3", "m4"]);
    expect(flattenThreadMessages([])).toEqual([]);
  });
});
