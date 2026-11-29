import { OtaPlatform } from "@prisma/client";
import { IsEnum } from "class-validator";

export class ResyncOtaDto {
  @IsEnum(OtaPlatform)
  platform!: OtaPlatform;
}
