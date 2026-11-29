import { IsString, MinLength } from "class-validator";

export class SuspendListingDto {
  @IsString()
  @MinLength(10, { message: "reason must be at least 10 characters" })
  reason!: string;
}
