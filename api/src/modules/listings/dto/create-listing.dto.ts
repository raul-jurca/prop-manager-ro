import { OtaPlatform } from "@prisma/client";
import {
  ArrayUnique,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from "class-validator";

const OTA_PLATFORMS: OtaPlatform[] = ["Booking", "Airbnb", "VRBO", "Expedia"];

export class CreateListingDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  title!: string;

  @IsString()
  @MinLength(1)
  property_id!: string;

  @IsString()
  @MinLength(1)
  assigned_agent_id!: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(OTA_PLATFORMS, { each: true })
  ota_platforms?: OtaPlatform[];

  // Accepted for wire-compatibility with the frontend CreateListingDto type,
  // but IGNORED by the service — new listings always start as DRAFT (§3).
  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  return_reason?: string;
}
