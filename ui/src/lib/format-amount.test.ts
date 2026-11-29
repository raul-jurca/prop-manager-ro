import { describe, expect, it } from "vitest";
import { formatAmount } from "@/lib/format-amount";

describe("formatAmount", () => {
  it("groups thousands the Romanian way and appends the currency", () => {
    expect(formatAmount(1840, "RON")).toBe("1.840 RON");
    expect(formatAmount(0, "EUR")).toBe("0 EUR");
  });
});
