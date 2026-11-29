import { Type } from "class-transformer";
import {
  IsEmail,
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import { BillingStatus, LegalForm, OrgPlan, OrgStatus } from "@prisma/client";
import { BrandingInputDto } from "./branding-input.dto";

/** Mirrors `../ui/src/types/organization.types.ts` → `CreateOrganizationDto = Omit<SystemOrganization, "id" | "createdAt">`. */
export class CreateOrganizationDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsString()
  @MinLength(1)
  cui!: string;

  @IsEnum(LegalForm)
  legalForm!: LegalForm;

  @IsString()
  @MinLength(1)
  registrationNumber!: string;

  @IsString()
  @MinLength(1)
  address!: string;

  @IsString()
  @MinLength(1)
  city!: string;

  @IsString()
  @MinLength(1)
  county!: string;

  @IsEmail()
  contactEmail!: string;

  @IsString()
  @MinLength(1)
  contactPhone!: string;

  @IsString()
  website!: string;

  @IsString()
  @MinLength(1)
  subdomain!: string;

  @IsEnum(OrgPlan)
  plan!: OrgPlan;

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

  @IsEmail()
  billingEmail!: string;

  @IsISO8601()
  renewalDate!: string;

  @IsOptional()
  @IsEnum(BillingStatus)
  billingStatus?: BillingStatus;

  @IsOptional()
  @IsString()
  internalNotes?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => BrandingInputDto)
  branding?: BrandingInputDto;

  // Derived/denormalized fields on the frontend's SystemOrganization type. Accepted for wire
  // compatibility (a naive client may spread the full TS shape) but always ignored by the service —
  // see "Resolved Ambiguities" #2, #3, #4, #6 in the plan.
  @IsOptional()
  @IsInt()
  currentUserCount?: number;

  @IsOptional()
  @IsInt()
  totalUsers?: number;

  @IsOptional()
  @IsInt()
  totalOwners?: number;

  @IsOptional()
  superUser?: unknown;
}
