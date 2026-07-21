import { IsIn, IsObject, IsOptional, IsString, MinLength } from "class-validator";

export const COMMIT_ENTITIES = [
  "listing-photo",
  "listing-document",
  "branding-logo",
  "avatar",
] as const;
export type CommitEntity = (typeof COMMIT_ENTITIES)[number];

export class CommitDto {
  @IsString()
  @MinLength(1)
  key!: string;

  @IsIn(COMMIT_ENTITIES)
  entity!: CommitEntity;

  @IsString()
  @MinLength(1)
  entityId!: string;

  @IsOptional()
  @IsObject()
  meta?: Record<string, unknown>;
}
