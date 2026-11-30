import { Prisma } from "@prisma/client";
import { isUniqueViolation } from "./prisma-errors";

function knownError(code: string, target?: unknown): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError("boom", {
    code,
    clientVersion: "test",
    meta: target === undefined ? undefined : { target },
  });
}

describe("isUniqueViolation", () => {
  it("is true for any P2002 without a field", () => {
    expect(isUniqueViolation(knownError("P2002"))).toBe(true);
  });

  it("matches the field against a column-list target", () => {
    const err = knownError("P2002", ["organization_id", "source", "externalRef"]);
    expect(isUniqueViolation(err, "externalRef")).toBe(true);
    expect(isUniqueViolation(err, "eventId")).toBe(false);
  });

  it("matches the field against an index-name target", () => {
    const err = knownError("P2002", "Booking_organization_id_source_externalRef_key");
    expect(isUniqueViolation(err, "externalRef")).toBe(true);
  });

  it("is false for other errors", () => {
    expect(isUniqueViolation(knownError("P2025"))).toBe(false);
    expect(isUniqueViolation(new Error("P2002"))).toBe(false);
    expect(isUniqueViolation(knownError("P2002", 42), "externalRef")).toBe(false);
  });
});
