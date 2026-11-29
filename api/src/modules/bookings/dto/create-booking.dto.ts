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
} from "class-validator";
import { trim } from "../../../common/utils/trim";
import { IsDateOnly, IsStayEnd } from "./booking-validators";

export class CreateBookingDto {
  @IsString()
  @IsNotEmpty()
  propertyId!: string;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  listingId?: string;

  @Transform(trim)
  @IsString()
  @Length(1, 200)
  guestName!: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(254)
  guestEmail?: string;

  /** First night, "YYYY-MM-DD". */
  @IsDateOnly()
  checkIn!: string;

  /** Departure day (exclusive), "YYYY-MM-DD"; after checkIn, at most 365 nights. */
  @IsDateOnly()
  @IsStayEnd("checkIn")
  checkOut!: string;

  /** Whole currency units. */
  @IsInt()
  @Min(0)
  totalAmount!: number;

  @IsOptional()
  @Matches(/^[A-Z]{3}$/, { message: "currency must be a 3-letter ISO code" })
  currency?: string;

  @IsOptional()
  @IsEnum(OtaPlatform)
  source?: OtaPlatform;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  externalRef?: string;
}
