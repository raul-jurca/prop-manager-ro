import { Type } from "class-transformer";
import { PropertyStatus } from "@prisma/client";
import { IsIn, IsInt, IsOptional, IsString, Min, MinLength } from "class-validator";
import { WIRE_PROPERTY_TYPES, WirePropertyType } from "../property.mapper";

const PROPERTY_STATUSES: PropertyStatus[] = ["ACTIVE", "INACTIVE", "ONBOARDING"];

export class UpdatePropertyDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  address?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  city?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  county?: string;

  @IsOptional()
  @IsString()
  owner_id?: string;

  /** Accepted but ignored — see CreatePropertyDto. Tenant reassignment is never allowed. */
  @IsOptional()
  @IsString()
  organization_id?: string;

  @IsOptional()
  @IsIn(PROPERTY_STATUSES)
  status?: PropertyStatus;

  @IsOptional()
  @IsString()
  thumbnail_url?: string;

  @IsOptional()
  @IsIn(WIRE_PROPERTY_TYPES)
  property_type?: WirePropertyType;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  rooms?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  bathrooms?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  max_guests?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  floor_area?: number;
}
