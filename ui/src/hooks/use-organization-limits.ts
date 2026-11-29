import { useAuth } from "@/lib/auth-context";
import { useOrganizationLimitsQuery } from "@/hooks/queries/use-organizations";
import { deriveOrganizationLimits, type OrganizationLimits } from "@/lib/organization-limits";

export type { OrganizationLimits } from "@/lib/organization-limits";

/**
 * User-limit fields of the current user's organization, from
 * `GET /organizations/:id` (`maxUsers` / `currentUserCount`). Freshness comes
 * from query invalidation: every user mutation invalidates `["organizations"]`.
 * While the organization loads the state is locked (`canAddUser: false`).
 */
export function useOrganizationLimits(): OrganizationLimits & { isLoading: boolean } {
  const { organization } = useAuth();
  const { data, isLoading } = useOrganizationLimitsQuery(organization?.id);
  return {
    ...deriveOrganizationLimits(data ?? null, organization?.name ?? ""),
    isLoading,
  };
}
