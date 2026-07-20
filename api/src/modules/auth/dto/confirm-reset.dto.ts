import { IsString, MinLength } from "class-validator";

export class ConfirmResetDto {
  @IsString()
  @MinLength(1)
  token!: string;

  @IsString()
  @MinLength(1)
  newPassword!: string;
}
