import { IsString, MinLength } from "class-validator";

export class PresignDownloadDto {
  @IsString()
  @MinLength(1)
  key!: string;
}
