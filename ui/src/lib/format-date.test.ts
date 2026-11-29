import { describe, expect, it } from "vitest";
import { formatDate } from "@/lib/format-date";

describe("formatDate", () => {
  it("formats a plain date (mock data) in English", () => {
    expect(formatDate("2025-05-24", "en")).toBe("May 24, 2025");
  });

  it("formats an ISO date-time (API) in Romanian", () => {
    expect(formatDate("2025-05-24T10:30:00", "ro")).toBe("24 mai 2025");
  });

  it("returns an unparseable value unchanged", () => {
    expect(formatDate("not a date", "en")).toBe("not a date");
  });
});
