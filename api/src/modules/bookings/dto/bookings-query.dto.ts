import { BookingStatus } from "@prisma/client";
import { IsDateString, IsEnum, IsOptional, IsString } from "class-validator";
import { PaginationQueryDto } from "../../../common/dto/pagination-query.dto";

export class BookingsQueryDto extends PaginationQueryDto {
  /** SYSTEM_ADMINISTRATOR tenant target; resolved by TenantInterceptor / @OrganizationId(). */
  @IsOptional()
  @IsString()
  organizationId?: string;

  @IsOptional()
  @IsString()
  propertyId?: string;

  @IsOptional()
  @IsString()
  listingId?: string;

  /** Stays overlapping [from, to] (date-only or ISO, the UTC day is used). */
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @IsEnum(BookingStatus)
  status?: BookingStatus;
}
