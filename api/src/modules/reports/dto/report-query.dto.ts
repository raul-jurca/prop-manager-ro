import { IsDateString, IsOptional, IsString } from "class-validator";

export class ReportQueryDto {
  /**
   * Only meaningful for SYSTEM_ADMINISTRATOR (impersonation target org).
   * The resolved tenant scope is read from the AsyncLocalStorage tenant
   * context via @OrganizationId(), not from this field directly — it is
   * declared here only so the global ValidationPipe's forbidNonWhitelisted
   * rule does not reject the `?organizationId=` query param.
   */
  @IsOptional()
  @IsString()
  organizationId?: string;

  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;
}
