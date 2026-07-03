export type { Organization } from "@/data/mockData";
export type {
  SystemOrganization,
  SystemOrgStatus,
  SystemOrgPlan,
  LegalForm,
  BillingStatus,
  SuperUserRef,
} from "@/data/mock-system-organizations";
import type { SystemOrganization } from "@/data/mock-system-organizations";

/** Payload for create/update — server assigns id + createdAt. */
export type CreateOrganizationDto = Omit<SystemOrganization, "id" | "createdAt">;
