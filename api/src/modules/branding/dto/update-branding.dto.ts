import { IsOptional, IsString, IsUrl, Length, Matches, ValidateIf } from "class-validator";

export class UpdateBrandingDto {
  @ValidateIf((o: UpdateBrandingDto) => o.slug !== undefined)
  @IsString()
  @Length(1, 63)
  @Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/, {
    message: "slug must contain only lowercase letters, digits, and hyphens",
  })
  slug?: string;

  @ValidateIf((o: UpdateBrandingDto) => o.organizationName !== undefined)
  @IsString()
  @Length(1, 200)
  organizationName?: string;

  @IsOptional()
  @IsUrl({}, { message: "logoUrl must be a valid URL" })
  logoUrl?: string | null;

  @ValidateIf((o: UpdateBrandingDto) => o.logoAltText !== undefined)
  @IsString()
  @Length(1, 200)
  logoAltText?: string;

  @ValidateIf((o: UpdateBrandingDto) => o.loginImageUrl !== undefined)
  @IsUrl({}, { message: "loginImageUrl must be a valid URL" })
  loginImageUrl?: string;

  @ValidateIf((o: UpdateBrandingDto) => o.loginImageAlt !== undefined)
  @IsString()
  @Length(1, 200)
  loginImageAlt?: string;

  @ValidateIf((o: UpdateBrandingDto) => o.tagline !== undefined)
  @IsString()
  @Length(0, 300)
  tagline?: string;

  @ValidateIf((o: UpdateBrandingDto) => o.primaryColor !== undefined)
  @Matches(/^#[0-9A-Fa-f]{6}$/, {
    message: "primaryColor must be a hex color like #4F46E5",
  })
  primaryColor?: string;

  @IsOptional()
  @IsUrl({}, { message: "faviconUrl must be a valid URL" })
  faviconUrl?: string | null;
}
