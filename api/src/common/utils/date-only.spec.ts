import { BadRequestException } from "@nestjs/common";
import {
  addDays,
  assertDateRange,
  daysBetween,
  parseDateOnly,
  parseDateParam,
  toDateKey,
} from "./date-only";

describe("date-only helpers", () => {
  it("parses date-only and ISO strings to the UTC day", () => {
    expect(parseDateOnly("2026-07-01").toISOString()).toBe("2026-07-01T00:00:00.000Z");
    expect(parseDateOnly("2026-07-01T23:30:00.000Z").toISOString()).toBe(
      "2026-07-01T00:00:00.000Z",
    );
    // The UTC day, not the local date before the offset.
    expect(toDateKey(parseDateOnly("2026-07-31T23:30:00-05:00"))).toBe("2026-08-01");
  });

  it("parseDateParam rejects strings that are not a real date with 400", () => {
    expect(toDateKey(parseDateParam("2026-07-01", "from"))).toBe("2026-07-01");
    for (const bad of ["2026-W05", "2026-02-30", "not-a-date"]) {
      expect(() => parseDateParam(bad, "from")).toThrow(BadRequestException);
    }
  });

  it("formats, adds and diffs days", () => {
    const d = parseDateOnly("2026-12-31");
    expect(toDateKey(addDays(d, 1))).toBe("2027-01-01");
    expect(daysBetween(d, parseDateOnly("2027-01-03"))).toBe(3);
  });

  it("assertDateRange accepts an inclusive span up to maxDays and rejects the rest", () => {
    const from = parseDateOnly("2026-01-01");
    expect(() => assertDateRange(from, parseDateOnly("2026-01-10"), 10)).not.toThrow();
    expect(() => assertDateRange(from, parseDateOnly("2026-01-11"), 10)).toThrow(
      BadRequestException,
    );
    expect(() => assertDateRange(parseDateOnly("2026-01-02"), from, 10)).toThrow(
      BadRequestException,
    );
  });
});
