import type { TFunction } from "i18next";
import { ApiError } from "@/lib/api-client";
import { apiErrorCode, isConflict, lockedFieldsError } from "@/lib/api-errors";
import { checklistFailures, isSectionKey } from "@/lib/listing-form";
import {
  allowedTypesLabel,
  MAX_LISTING_PHOTOS,
  maxUploadMb,
  UploadRejectedError,
} from "@/lib/upload-rules";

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

/**
 * Contact dialogs (start a property thread): `422 NO_RECIPIENT` → the dialog's own key (no agent
 * assigned / no owner), anything else the API message (e.g. a validation error), else the retry hint.
 */
export function startThreadErrorMessage(
  err: unknown,
  t: TFunction,
  noRecipientKey: string,
): string {
  if (apiErrorCode(err) === "NO_RECIPIENT") return t(noRecipientKey);
  return apiErrorMessage(err, t);
}

/**
 * Toast for a failed "send for approval": a 422 `CHECKLIST_INCOMPLETE` names
 * the failing checklist sections, anything else the API message.
 */
export function listingSubmitErrorToast(
  err: unknown,
  t: TFunction,
): { title: string; description: string } {
  const failing = checklistFailures(err);
  if (failing) {
    return {
      title: t("agent.editor.checklistIncomplete"),
      description: failing
        .map((item) => (isSectionKey(item.id) ? t(`agent.editor.sections.${item.id}`) : item.label))
        .join(", "),
    };
  }
  return { title: t("agent.editor.submitFailed"), description: apiErrorMessage(err, t) };
}

/**
 * Toast text for a failed upload / download / photo delete (`filesService`): the file's format /
 * size / emptiness with the kind's limits, storage not configured (503), the storage `PUT` failed,
 * the document's object is missing, 403 → not allowed; anything else the generic retry hint.
 */
export function fileErrorMessage(err: unknown, t: TFunction): string {
  if (err instanceof UploadRejectedError) {
    if (err.reason === "type")
      return t("files.errors.type", { types: allowedTypesLabel(err.kind) });
    if (err.reason === "size") return t("files.errors.size", { size: maxUploadMb(err.kind) });
    if (err.reason === "limit") return t("files.errors.photoLimit", { max: MAX_LISTING_PHOTOS });
    return t("files.errors.empty");
  }
  switch (apiErrorCode(err)) {
    case "STORAGE_NOT_CONFIGURED":
      return t("files.errors.storageNotConfigured");
    case "UPLOAD_FAILED":
    case "FILE_NOT_UPLOADED":
      return t("files.errors.uploadFailed");
    case "FILE_NOT_FOUND":
      return t("files.errors.fileMissing");
  }
  if (err instanceof ApiError && err.status === 403) return t("files.errors.forbidden");
  return t("errors.tryAgain");
}
