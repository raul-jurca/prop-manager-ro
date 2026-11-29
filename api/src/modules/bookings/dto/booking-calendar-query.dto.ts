import { IsDateString, IsOptional, IsString } from "class-validator";

export class BookingCalendarQueryDto {
  /** SYSTEM_ADMINISTRATOR tenant target; resolved by TenantInterceptor / @OrganizationId(). */
  @IsOptional()
  @IsString()
  organizationId?: string;

  @IsOptional()
  @IsString()
  propertyId?: string;

  @IsDateString()
  from!: string;

  @IsDateString()
  to!: string;
}
