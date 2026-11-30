import type { TenantBranding } from "@/types/tenant-branding.types";

/** Platform branding: the login screen's fallback and the API's answer for an unknown slug. */
export const DEFAULT_BRANDING: TenantBranding = {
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

export type BrandingSource =
  | { kind: "slug"; key: string }
  | { kind: "org"; key: string }
  | { kind: "default"; key: "default" };

/**
 * Where the tenant branding comes from, highest priority first:
 *   1. the host subdomain (`vila-oana.localhost` → public by-slug lookup),
 *   2. the signed-in user's organization,
 *   3. the demo-panel org override (mock mode only),
 *   4. the default platform branding.
 */
export function resolveBrandingSource(input: {
  hostSlug: string | null;
  orgId: string | null | undefined;
  demoOrgId: string | null;
  useMocks: boolean;
}): BrandingSource {
  if (input.hostSlug) return { kind: "slug", key: input.hostSlug };
  if (input.orgId) return { kind: "org", key: input.orgId };
  if (input.useMocks && input.demoOrgId) return { kind: "org", key: input.demoOrgId };
  return { kind: "default", key: "default" };
}

/** The branding images uploaded through the files API (`UploadKind` values). */
export type BrandingImageKind = "logo" | "login-image";

/** The `TenantBranding` field each branding image kind sets. */
export const BRANDING_IMAGE_FIELD: Record<BrandingImageKind, "logoUrl" | "loginImageUrl"> = {
  logo: "logoUrl",
  "login-image": "loginImageUrl",
};

/**
 * `branding` with only the uploaded image's URL replaced: an upload is committed at once, so the
 * editor merges it into its draft (keeping the other unsaved edits) and the hook into the cache.
 */
export function applyUploadedBrandingImage(
  branding: TenantBranding,
  kind: BrandingImageKind,
  url: string,
): TenantBranding {
  return { ...branding, [BRANDING_IMAGE_FIELD[kind]]: url };
}
