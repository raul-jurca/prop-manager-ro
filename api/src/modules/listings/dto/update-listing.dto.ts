import { OtaPlatform } from "@prisma/client";
import { Type } from "class-transformer";
import {
  ArrayUnique,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from "class-validator";
import { CalendarBlockDto } from "./calendar-block.dto";
import { UpdatePricingDto } from "./update-pricing.dto";

const OTA_PLATFORMS: OtaPlatform[] = ["Booking", "Airbnb", "VRBO", "Expedia"];

/**
 * Unified content patch — mirrors the single FormState save in
 * ../ui/src/routes/listings.$id.edit.tsx. NOTE: no `status` field — status
 * changes go through POST /listings/:id/transition only. `forbidNonWhitelisted`
 * makes a `status` in the body a 400.
 */
export class UpdateListingDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  title?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsIn(OTA_PLATFORMS, { each: true })
  ota_platforms?: OtaPlatform[];

  @IsOptional()
  @IsString()
  houseRules?: string;

  @IsOptional()
  @IsString()
  defaultAvailability?: string;

  @IsOptional()
  @IsString()
  checkinInfo?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  checkinDays?: string[];

  /** Replace-set of amenity keys (e.g. ["WiFi","Parking","AC"]). */
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  amenities?: string[];

  @IsOptional()
  @ValidateNested()
  @Type(() => UpdatePricingDto)
  pricing?: UpdatePricingDto;

  /** Replace-set of blocked calendar periods. */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CalendarBlockDto)
  calendarBlocks?: CalendarBlockDto[];
}
