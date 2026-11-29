import { BadRequestException } from "@nestjs/common";
import { assertValidStay, isDateOnly, stayError } from "./bookings.util";

const day = (value: string): Date => new Date(`${value}T00:00:00.000Z`);

describe("isDateOnly", () => {
  it.each(["2026-07-01", "2028-02-29"])("accepts %s", (value) => {
    expect(isDateOnly(value)).toBe(true);
  });

  it.each(["2026-02-30", "2026-7-1", "2026-07-01T00:00:00Z", "", 20260701, null])(
    "rejects %p",
    (value) => {
      expect(isDateOnly(value)).toBe(false);
    },
  );
});

describe("stayError / assertValidStay", () => {
  it("accepts a one-night stay and a 365-night stay", () => {
    expect(stayError(day("2026-07-01"), day("2026-07-02"))).toBeNull();
    expect(stayError(day("2026-01-01"), day("2027-01-01"))).toBeNull();
  });

  it("rejects an empty, reversed or too long stay", () => {
    expect(stayError(day("2026-07-01"), day("2026-07-01"))).toMatch(/after/);
    expect(stayError(day("2026-07-02"), day("2026-07-01"))).toMatch(/after/);
    expect(stayError(day("2026-01-01"), day("2027-01-02"))).toMatch(/365/);
    expect(() => assertValidStay(day("2026-07-02"), day("2026-07-01"))).toThrow(
      BadRequestException,
    );
  });
});
