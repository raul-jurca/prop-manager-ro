import { IsOptional, IsString, Matches } from "class-validator";

/** Optional per-field override merged over the default TenantBranding on create/replace. */
export class BrandingInputDto {
  @IsOptional()
  @IsString()
  slug?: string;

  @IsOptional()
  @IsString()
  organizationName?: string;

  @IsOptional()
  @IsString()
  logoUrl?: string | null;

  @IsOptional()
  @IsString()
  logoAltText?: string;

  @IsOptional()
  @IsString()
  loginImageUrl?: string;

  @IsOptional()
  @IsString()
  loginImageAlt?: string;

  @IsOptional()
  @IsString()
  tagline?: string;

  @IsOptional()
  @Matches(/^#[0-9A-Fa-f]{6}$/, {
    message: "primaryColor must be a 6-digit hex color, e.g. #4F46E5",
  })
  primaryColor?: string;

  @IsOptional()
  @IsString()
  faviconUrl?: string | null;
}
