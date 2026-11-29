import type { TFunction } from "i18next";
import { ApiError } from "@/lib/api-client";
import { userLimitError } from "@/lib/api-errors";
import type { User } from "@/types/user.types";

/** `/org/users` order: pending invitations first, otherwise the API order. */
export function sortUsersInvitedFirst(list: readonly User[]): User[] {
  const rank = (u: User) => (u.status === "INVITED" ? 0 : 1);
  return [...list].sort((a, b) => rank(a) - rank(b));
}

export interface AdminUserFilters {
  search: string;
  /** `"ALL"` or an organization id. */
  orgId: string;
  /** `"ALL"` or a role. */
  role: string;
  /** `"ALL"` or a status. */
  status: string;
}

/** Users shown by `/admin/users`: everyone but `REMOVED`. */
export function visibleAdminUsers(list: readonly User[]): User[] {
  return list.filter((u) => u.status !== "REMOVED");
}

/** `/admin/users` filter bar: organization, role, status and a name/email search. */
export function filterAdminUsers(list: readonly User[], filters: AdminUserFilters): User[] {
  const search = filters.search.trim().toLowerCase();
  return list.filter((u) => {
    if (filters.orgId !== "ALL" && u.organization_id !== filters.orgId) return false;
    if (filters.role !== "ALL" && u.role !== filters.role) return false;
    if (filters.status !== "ALL" && (u.status ?? "ACTIVE") !== filters.status) return false;
    if (
      search &&
      !u.name.toLowerCase().includes(search) &&
      !u.email.toLowerCase().includes(search)
    ) {
      return false;
    }
    return true;
  });
}

/**
 * Toast text for a failed user mutation: the translated user-limit message for
 * `403 USER_LIMIT_REACHED`, else the API message, else `errors.tryAgain`.
 */
export function userMutationErrorMessage(err: unknown, t: TFunction): string {
  const limit = userLimitError(err);
  if (limit) return t("errors.userLimitReached", { max: limit.maxUsers });
  if (err instanceof ApiError && err.message) return err.message;
  return t("errors.tryAgain");
}
