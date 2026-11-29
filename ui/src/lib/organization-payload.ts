import type { CreateOrganizationDto, SystemOrganization } from "@/types/organization.types";
import type { TenantBranding } from "@/types/tenant-branding.types";

/** Branding body the API accepts (`BrandingInputDto` / `UpdateBrandingDto` have no `organizationId`). */
export type BrandingPatch = Omit<TenantBranding, "organizationId">;

/** Organization body for `POST /organizations` and `PUT /organizations/:id`. */
export type OrganizationPayload = Omit<
  CreateOrganizationDto,
  "totalUsers" | "totalOwners" | "superUser" | "currentUserCount" | "branding"
> & { branding: BrandingPatch };

/** Fields an ORG_ADMIN may change on their own organization (the rest are locked). */
export const ORG_ADMIN_EDITABLE_FIELDS = [
  "name",
  "address",
  "city",
  "county",
  "contactEmail",
  "contactPhone",
  "website",
] as const;

export type OrgAdminEditableField = (typeof ORG_ADMIN_EDITABLE_FIELDS)[number];
export type OrgAdminPatch = Partial<Pick<SystemOrganization, OrgAdminEditableField>>;

/** Drops `organizationId` — the API takes the org from the URL. */
export function toBrandingPatch(branding: TenantBranding): BrandingPatch {
  const { organizationId: _organizationId, ...patch } = branding;
  return patch;
}

/**
 * Strips what the API assigns or derives (`id`, `createdAt`, the user/owner
 * counters, `superUser`) — the API's whitelisting validation rejects them with
 * a 400 — and `branding.organizationId`.
 */
export function toOrganizationPayload(org: SystemOrganization): OrganizationPayload {
  const {
    id: _id,
    createdAt: _createdAt,
    totalUsers: _totalUsers,
    totalOwners: _totalOwners,
    superUser: _superUser,
    currentUserCount: _currentUserCount,
    branding,
    ...rest
  } = org;
  return { ...rest, branding: toBrandingPatch(branding) };
}

/** Only the ORG_ADMIN-editable fields whose value differs from `original`. */
export function toOrgAdminPatch(
  draft: Pick<SystemOrganization, OrgAdminEditableField>,
  original: Pick<SystemOrganization, OrgAdminEditableField>,
): OrgAdminPatch {
  const patch: OrgAdminPatch = {};
  for (const key of ORG_ADMIN_EDITABLE_FIELDS) {
    if (draft[key] !== original[key]) patch[key] = draft[key];
  }
  return patch;
}
