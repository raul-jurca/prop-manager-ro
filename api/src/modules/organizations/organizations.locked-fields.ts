/** api/CLAUDE.md §6 — reproduced verbatim. Fields an ORG_ADMIN may never write via PATCH /api/organizations/:id. */
export const ORG_ADMIN_LOCKED_FIELDS = [
  "plan",
  "maxUsers",
  "maxProperties",
  "maxListingsPerProperty",
  "status",
  "billingStatus",
  "billingEmail",
  "renewalDate",
  "cui",
  "legalForm",
  "registrationNumber",
  "subdomain", // subdomain change requires sysadmin
  "internalNotes",
  "currentUserCount", // denormalized, never settable (see Resolved Ambiguities #6)
] as const;

export type OrgAdminLockedField = (typeof ORG_ADMIN_LOCKED_FIELDS)[number];
