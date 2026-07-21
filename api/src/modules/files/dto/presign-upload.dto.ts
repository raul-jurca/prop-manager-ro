import { DocumentKind } from "@prisma/client";
import { Type } from "class-transformer";
import { IsIn, IsInt, IsOptional, IsString, Min, MinLength } from "class-validator";

export const UPLOAD_KINDS = ["photo", "document", "logo", "avatar", "login-image"] as const;
export type UploadKind = (typeof UPLOAD_KINDS)[number];

export class PresignUploadDto {
  @IsIn(UPLOAD_KINDS)
  kind!: UploadKind;

  @IsOptional()
  @IsString()
  listingId?: string;

  @IsString()
  @MinLength(1)
  mimeType!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  sizeBytes!: number;

  @IsString()
  @MinLength(1)
  fileName!: string;

  @IsOptional()
  @IsIn(Object.values(DocumentKind))
  documentKind?: DocumentKind;

  @IsOptional()
  @IsString()
  entityId?: string;
}
