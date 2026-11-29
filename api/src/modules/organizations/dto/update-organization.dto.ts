import { IsEmail, IsEnum, IsInt, IsISO8601, IsOptional, IsString, Min } from "class-validator";
import { BillingStatus, LegalForm, OrgPlan, OrgStatus } from "@prisma/client";

/**
 * PATCH /api/organizations/:id body. Fields below the divider are `ORG_ADMIN_LOCKED_FIELDS`
 * (api/CLAUDE.md §6) — accepted here so SYSTEM_ADMINISTRATOR can set them, but
 * `OrganizationsService.assertNoLockedFieldViolations` rejects them for ORG_ADMIN with
 * `403 LOCKED_FIELD`. `branding` is deliberately NOT a field here — see Resolved Ambiguities #5.
 */
export class UpdateOrganizationDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  county?: string;

  @IsOptional()
  @IsEmail()
  contactEmail?: string;

  @IsOptional()
  @IsString()
  contactPhone?: string;

  @IsOptional()
  @IsString()
  website?: string;

  // ---- ORG_ADMIN_LOCKED_FIELDS (SYSTEM_ADMINISTRATOR only) ----

  @IsOptional()
  @IsEnum(OrgPlan)
  plan?: OrgPlan;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxUsers?: number;

  @IsOptional()
  @IsInt()
  maxProperties?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxListingsPerProperty?: number;

  @IsOptional()
  @IsEnum(OrgStatus)
  status?: OrgStatus;

  @IsOptional()
  @IsEnum(BillingStatus)
  billingStatus?: BillingStatus;

  @IsOptional()
  @IsEmail()
  billingEmail?: string;

  @IsOptional()
  @IsISO8601()
  renewalDate?: string;

  @IsOptional()
  @IsString()
  cui?: string;

  @IsOptional()
  @IsEnum(LegalForm)
  legalForm?: LegalForm;

  @IsOptional()
  @IsString()
  registrationNumber?: string;

  @IsOptional()
  @IsString()
  subdomain?: string;

  @IsOptional()
  @IsString()
  internalNotes?: string;

  /** Accepted so the locked-field check is uniform across all 14 fields; never persisted (Resolved Ambiguities #6). */
  @IsOptional()
  @IsInt()
  currentUserCount?: number;
}
