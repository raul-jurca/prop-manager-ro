import { Type } from "class-transformer";
import { IsIn, IsInt, IsOptional, IsString, Min, MinLength } from "class-validator";
import { WIRE_PROPERTY_TYPES, WirePropertyType } from "../property.mapper";

export class CreatePropertyDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsString()
  @MinLength(1)
  address!: string;

  @IsString()
  @MinLength(1)
  city!: string;

  @IsString()
  @MinLength(1)
  county!: string;

  @IsString()
  owner_id!: string;

  /**
   * Accepted for whitelist compatibility with the frontend's CreatePropertyDto (which spreads the
   * full Property shape) but NEVER trusted — the tenant is always @OrganizationId() from the JWT.
   * See api/CLAUDE.md §1/§6/§12: "Never read organization_id from the body."
   */
  @IsOptional()
  @IsString()
  organization_id?: string;

  @IsIn(WIRE_PROPERTY_TYPES)
  property_type!: WirePropertyType;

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
