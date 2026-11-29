import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api-client";
import {
  apiErrorCode,
  isConflict,
  lockedFieldsError,
  userLimitError,
  validationErrorFields,
} from "@/lib/api-errors";

const limit = new ApiError(403, "User limit reached", {
  code: "USER_LIMIT_REACHED",
  body: { code: "USER_LIMIT_REACHED", maxUsers: 100, currentCount: 100 },
});
const locked = new ApiError(403, "Locked", {
  code: "LOCKED_FIELD",
  body: { code: "LOCKED_FIELD", fields: ["cui", "plan"] },
});

describe("api-errors", () => {
  it("apiErrorCode reads ApiError.code only", () => {
    expect(apiErrorCode(limit)).toBe("USER_LIMIT_REACHED");
    expect(apiErrorCode(new ApiError(500, "x"))).toBeUndefined();
    expect(apiErrorCode(new Error("x"))).toBeUndefined();
    expect(apiErrorCode("nope")).toBeUndefined();
  });

  it("userLimitError exposes maxUsers and currentCount from the body", () => {
    expect(userLimitError(limit)).toEqual({ maxUsers: 100, currentCount: 100 });
    expect(
      userLimitError(new ApiError(403, "x", { code: "USER_LIMIT_REACHED", body: {} })),
    ).toEqual({ maxUsers: 0, currentCount: 0 });
  });

  it("userLimitError is null for other errors", () => {
    expect(userLimitError(locked)).toBeNull();
    expect(userLimitError(new ApiError(409, "x", { code: "USER_LIMIT_REACHED" }))).toBeNull();
    expect(userLimitError(new Error("x"))).toBeNull();
  });

  it("lockedFieldsError returns the locked field names", () => {
    expect(lockedFieldsError(locked)).toEqual(["cui", "plan"]);
    expect(lockedFieldsError(new ApiError(403, "x", { code: "LOCKED_FIELD" }))).toEqual([]);
    expect(lockedFieldsError(limit)).toBeNull();
  });

  it("isConflict matches 409 only", () => {
    expect(isConflict(new ApiError(409, "dup", { code: "CONFLICT" }))).toBe(true);
    expect(isConflict(limit)).toBe(false);
    expect(isConflict(new Error("x"))).toBe(false);
  });

  it("validationErrorFields lists the VALIDATION_ERROR field names", () => {
    const invalid = new ApiError(400, "Invalid", {
      code: "VALIDATION_ERROR",
      body: { errors: [{ field: "sizeBytes", message: "x" }, { message: "no field" }, "junk"] },
    });
    expect(validationErrorFields(invalid)).toEqual(["sizeBytes"]);
    expect(validationErrorFields(new ApiError(400, "x", { code: "VALIDATION_ERROR" }))).toEqual([]);
    expect(validationErrorFields(new ApiError(400, "x", { code: "OTHER", body: {} }))).toBeNull();
    expect(validationErrorFields(new Error("x"))).toBeNull();
  });
});
