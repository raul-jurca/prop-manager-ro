import { describe, expect, it } from "vitest";
import type { TFunction } from "i18next";
import { ApiError } from "@/lib/api-client";
import {
  apiErrorMessage,
  brandingSaveErrorMessage,
  organizationSaveErrorMessage,
} from "@/lib/mutation-errors";

const t = ((key: string, opts?: Record<string, unknown>) =>
  opts ? `${key} ${JSON.stringify(opts)}` : key) as unknown as TFunction;

describe("mutation-errors", () => {
  it("apiErrorMessage returns the API message, else the generic hint", () => {
    expect(apiErrorMessage(new ApiError(400, "primaryColor must be a hex colour"), t)).toBe(
      "primaryColor must be a hex colour",
    );
    expect(apiErrorMessage(new Error("boom"), t)).toBe("errors.tryAgain");
    expect(apiErrorMessage(new ApiError(500, ""), t)).toBe("errors.tryAgain");
  });

  it("brandingSaveErrorMessage maps a 409 to errors.slugTaken", () => {
    expect(brandingSaveErrorMessage(new ApiError(409, "Slug taken", { code: "CONFLICT" }), t)).toBe(
      "errors.slugTaken",
    );
    expect(brandingSaveErrorMessage(new ApiError(400, "Bad URL"), t)).toBe("Bad URL");
  });

  it("organizationSaveErrorMessage maps 403 LOCKED_FIELD to errors.lockedFields", () => {
    const err = new ApiError(403, "Locked", {
      code: "LOCKED_FIELD",
      body: { code: "LOCKED_FIELD", fields: ["cui", "plan"] },
    });
    expect(organizationSaveErrorMessage(err, t)).toBe('errors.lockedFields {"fields":"cui, plan"}');
    expect(organizationSaveErrorMessage(new ApiError(403, "Forbidden"), t)).toBe("Forbidden");
  });
});
