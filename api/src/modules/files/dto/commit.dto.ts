import { IsIn, IsObject, IsOptional, IsString, MinLength } from "class-validator";
import { IsKeyId } from "../file-keys";

export const COMMIT_ENTITIES = [
  "listing-photo",
  "listing-document",
  "branding-logo",
  "branding-login-image",
  "avatar",
] as const;
export type CommitEntity = (typeof COMMIT_ENTITIES)[number];

export class CommitDto {
  @IsString()
  @MinLength(1)
  key!: string;

  @IsIn(COMMIT_ENTITIES)
  entity!: CommitEntity;

  /** Listing id (photo / document), organization id (branding) or user id (avatar). */
  @IsString()
  @IsKeyId()
  entityId!: string;

  @IsOptional()
  @IsObject()
  meta?: Record<string, unknown>;
}
