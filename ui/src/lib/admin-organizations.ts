import type {
  SystemOrganization,
  SystemOrgPlan,
  SystemOrgStatus,
} from "@/types/organization.types";

export interface AdminOrganizationFilter {
  search: string;
  status: SystemOrgStatus | "ALL";
  plan: SystemOrgPlan | "ALL";
}

/** `/admin/organizations` filter bar: status, plan and a name / CUI / contact-email search. */
export function filterAdminOrganizations(
  list: SystemOrganization[],
  { search, status, plan }: AdminOrganizationFilter,
): SystemOrganization[] {
  const q = search.trim().toLowerCase();
  return list.filter((o) => {
    if (status !== "ALL" && o.status !== status) return false;
    if (plan !== "ALL" && o.plan !== plan) return false;
    if (!q) return true;
    return (
      o.name.toLowerCase().includes(q) ||
      o.cui.toLowerCase().includes(q) ||
      o.contactEmail.toLowerCase().includes(q)
    );
  });
}
