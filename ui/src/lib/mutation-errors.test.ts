import { describe, expect, it } from "vitest";
import type { TFunction } from "i18next";
import { ApiError } from "@/lib/api-client";
import {
  apiErrorMessage,
  brandingSaveErrorMessage,
  listingSubmitErrorToast,
  organizationSaveErrorMessage,
  startThreadErrorMessage,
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

  it("startThreadErrorMessage maps 422 NO_RECIPIENT to the given key, else the API message", () => {
    const noRecipient = new ApiError(422, "No recipient", { code: "NO_RECIPIENT" });
    expect(startThreadErrorMessage(noRecipient, t, "messages.noRecipientAgent")).toBe(
      "messages.noRecipientAgent",
    );
    expect(startThreadErrorMessage(new ApiError(404, "Property not found"), t, "x")).toBe(
      "Property not found",
    );
    expect(startThreadErrorMessage(new Error("offline"), t, "x")).toBe("errors.tryAgain");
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

  it("listingSubmitErrorToast names the failing checklist sections on a 422", () => {
    const err = new ApiError(422, "Checklist incomplete", {
      code: "CHECKLIST_INCOMPLETE",
      body: {
        items: [
          { id: "photos", label: "Photos" },
          { id: "custom", label: "Custom item" },
        ],
      },
    });
    expect(listingSubmitErrorToast(err, t)).toEqual({
      title: "agent.editor.checklistIncomplete",
      description: "agent.editor.sections.photos, Custom item",
    });
  });

  it("listingSubmitErrorToast falls back to the API message", () => {
    expect(listingSubmitErrorToast(new ApiError(409, "Invalid transition"), t)).toEqual({
      title: "agent.editor.submitFailed",
      description: "Invalid transition",
    });
  });
});
