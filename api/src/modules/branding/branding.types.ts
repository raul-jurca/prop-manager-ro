import type { TenantBranding } from "@prisma/client";

/**
 * Wire shape returned by every `/api/branding/*` endpoint. Matches
 * `TenantBranding` in `ui/src/types/tenant-branding.types.ts` exactly —
 * camelCase, no `data` envelope, no internal timestamps.
 */
export interface TenantBrandingResponse {
  organizationId: string;
  slug: string;
  organizationName: string;
  logoUrl: string | null;
  logoAltText: string;
  loginImageUrl: string;
  loginImageAlt: string;
  tagline: string;
  primaryColor: string;
  faviconUrl: string | null;
}

export function toTenantBrandingResponse(row: TenantBranding): TenantBrandingResponse {
  return {
    organizationId: row.organization_id,
    slug: row.slug,
    organizationName: row.organizationName,
    logoUrl: row.logoUrl,
    logoAltText: row.logoAltText,
    loginImageUrl: row.loginImageUrl,
    loginImageAlt: row.loginImageAlt,
    tagline: row.tagline,
    primaryColor: row.primaryColor,
    faviconUrl: row.faviconUrl,
  };
}

/**
 * Returned by `GET /api/branding/by-slug/:slug` when no organization owns
 * that slug — mirrors `DEFAULT_BRANDING` in `ui/src/data/mock-branding.ts`
 * so the pre-login screen always has sane branding to render.
 */
export const DEFAULT_BRANDING: TenantBrandingResponse = {
  organizationId: "default",
  slug: "default",
  organizationName: "PMS Platform",
  logoUrl: null,
  logoAltText: "PMS Platform",
  loginImageUrl: "https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=800&q=80",
  loginImageAlt: "Property management",
  tagline: "Your properties, managed with excellence.",
  primaryColor: "#4F46E5",
  faviconUrl: null,
};
