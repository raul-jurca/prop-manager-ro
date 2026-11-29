import { Role } from "@prisma/client";
import { IsDateString, IsIn, IsOptional, IsString } from "class-validator";
import { PaginationQueryDto } from "../../../common/dto/pagination-query.dto";
import { AUDIT_SYSTEM_ROLE, AuditRoleFilter } from "../audit.repository";

const AUDIT_ROLE_FILTERS: AuditRoleFilter[] = [...Object.values(Role), AUDIT_SYSTEM_ROLE];

export class AuditQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsString()
  entity?: string;

  @IsOptional()
  @IsString()
  actor?: string;

  /** Exact action string, e.g. `listing.transition`. */
  @IsOptional()
  @IsString()
  action?: string;

  /** Actor role, or `SYSTEM` for rows written without an actor. */
  @IsOptional()
  @IsIn(AUDIT_ROLE_FILTERS)
  role?: AuditRoleFilter;

  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  /** Only honored for SYSTEM_ADMINISTRATOR — see AuditService.resolveOrganizationId. */
  @IsOptional()
  @IsString()
  organizationId?: string;
}
