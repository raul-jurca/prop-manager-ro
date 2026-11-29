import { OtaPlatform } from "@prisma/client";
import { IsEnum, IsObject } from "class-validator";

export class ConnectOtaDto {
  @IsEnum(OtaPlatform)
  platform!: OtaPlatform;

  /** Channel-manager credentials. Validated then discarded — never persisted (api/CLAUDE.md §12). */
  @IsObject()
  credentials!: Record<string, unknown>;
}
