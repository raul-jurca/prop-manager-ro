import { ApiError } from "@/lib/api-client";

/**
 * Typed readers for the API error codes the UI reacts to. Every screen maps
 * these to its own i18n keys instead of parsing `ApiError.body` inline.
 */

function bodyField(err: ApiError, key: string): unknown {
  const body = err.body;
  if (typeof body !== "object" || body === null) return undefined;
  return (body as Record<string, unknown>)[key];
}

/** The API error code (`ApiError.code`), or `undefined` for anything else. */
export function apiErrorCode(err: unknown): string | undefined {
  return err instanceof ApiError ? err.code : undefined;
}

/** `403 USER_LIMIT_REACHED` (invite, reactivate, restore) → the limit numbers, else `null`. */
export function userLimitError(err: unknown): { maxUsers: number; currentCount: number } | null {
  if (!(err instanceof ApiError) || err.status !== 403 || err.code !== "USER_LIMIT_REACHED") {
    return null;
  }
  const maxUsers = bodyField(err, "maxUsers");
  const currentCount = bodyField(err, "currentCount");
  return {
    maxUsers: typeof maxUsers === "number" ? maxUsers : 0,
    currentCount: typeof currentCount === "number" ? currentCount : 0,
  };
}

/** `403 LOCKED_FIELD` (ORG_ADMIN organization edit) → the locked field names, else `null`. */
export function lockedFieldsError(err: unknown): string[] | null {
  if (!(err instanceof ApiError) || err.status !== 403 || err.code !== "LOCKED_FIELD") {
    return null;
  }
  const fields = bodyField(err, "fields");
  return Array.isArray(fields) ? fields.filter((f): f is string => typeof f === "string") : [];
}

/** `409 CONFLICT` (duplicate email, taken slug, wrong user status). */
export function isConflict(err: unknown): boolean {
  return err instanceof ApiError && err.status === 409;
}

/** `400 VALIDATION_ERROR` → the field names of its `errors[]` (`{ field, message }`), else `null`. */
export function validationErrorFields(err: unknown): string[] | null {
  if (!(err instanceof ApiError) || err.code !== "VALIDATION_ERROR") return null;
  const errors = bodyField(err, "errors");
  if (!Array.isArray(errors)) return [];
  return errors
    .map((e: unknown) =>
      typeof e === "object" && e !== null ? (e as { field?: unknown }).field : undefined,
    )
    .filter((f): f is string => typeof f === "string");
}
