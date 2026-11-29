import type { TFunction } from "i18next";
import { ApiError } from "@/lib/api-client";
import { isConflict, lockedFieldsError } from "@/lib/api-errors";

/** Toast text for a failed mutation: the API's message (e.g. a validation error), else a generic retry hint. */
export function apiErrorMessage(err: unknown, t: TFunction): string {
  if (err instanceof ApiError && err.message) return err.message;
  return t("errors.tryAgain");
}

/** Branding save: a `409` means the slug belongs to another organization. */
export function brandingSaveErrorMessage(err: unknown, t: TFunction): string {
  if (isConflict(err)) return t("errors.slugTaken");
  return apiErrorMessage(err, t);
}

/** Organization edit: `403 LOCKED_FIELD` names the fields only a system administrator may change. */
export function organizationSaveErrorMessage(err: unknown, t: TFunction): string {
  const locked = lockedFieldsError(err);
  if (locked) return t("errors.lockedFields", { fields: locked.join(", ") });
  return apiErrorMessage(err, t);
}
