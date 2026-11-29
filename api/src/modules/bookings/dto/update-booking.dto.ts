import { OtaPlatform } from "@prisma/client";
import { Transform } from "class-transformer";
import {
  IsEmail,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
} from "class-validator";
import { trim } from "../../../common/utils/trim";
import { IsDateOnly, IsStayEnd } from "./booking-validators";

/**
 * Every field optional. Nullable columns (`listingId`, `guestEmail`, `source`, `externalRef`)
 * accept `null` to clear them; the others reject `null`. Status, property and organization
 * cannot change here (cancel has its own route). When only one of checkIn / checkOut is sent,
 * the service validates the merged stay.
 */
export class UpdateBookingDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  listingId?: string | null;

  @ValidateIf((dto: UpdateBookingDto) => dto.guestName !== undefined)
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  guestName?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  guestEmail?: string | null;

  @ValidateIf((dto: UpdateBookingDto) => dto.checkIn !== undefined)
  @IsDateOnly()
  checkIn?: string;

  @ValidateIf((dto: UpdateBookingDto) => dto.checkOut !== undefined)
  @IsDateOnly()
  @IsStayEnd("checkIn")
  checkOut?: string;

  @ValidateIf((dto: UpdateBookingDto) => dto.totalAmount !== undefined)
  @IsInt()
  @Min(0)
  totalAmount?: number;

  @ValidateIf((dto: UpdateBookingDto) => dto.currency !== undefined)
  @Matches(/^[A-Z]{3}$/, { message: "currency must be a 3-letter ISO code" })
  currency?: string;

  @IsOptional()
  @IsEnum(OtaPlatform)
  source?: OtaPlatform | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  externalRef?: string | null;
}
