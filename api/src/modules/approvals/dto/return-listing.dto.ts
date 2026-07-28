import { IsString, MinLength } from "class-validator";

export class ReturnListingDto {
  @IsString()
  @MinLength(20, { message: "reason must be at least 20 characters" })
  reason!: string;
}
