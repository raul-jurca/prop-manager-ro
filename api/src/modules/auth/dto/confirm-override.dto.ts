import { IsString, MinLength } from "class-validator";

export class ConfirmOverrideDto {
  @IsString()
  @MinLength(1)
  confirmToken!: string;
}
