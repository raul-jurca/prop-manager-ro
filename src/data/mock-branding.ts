import type { TenantBranding } from "@/types/tenant-branding.types";

export const DEFAULT_BRANDING: TenantBranding = {
  organizationId: "default",
  slug: "default",
  organizationName: "PMS Platform",
  logoUrl: null,
  logoAltText: "PMS Platform",
  loginImageUrl:
    "https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=800&q=80",
  loginImageAlt: "Property management",
  tagline: "Your properties, managed with excellence.",
  primaryColor: "#4F46E5",
  faviconUrl: null,
};

const vilaOana: TenantBranding = {
  organizationId: "org_001",
  slug: "vila-oana",
  organizationName: "Vila Oana SRL",
  logoUrl: null,
  logoAltText: "Vila Oana SRL",
  loginImageUrl:
    "https://images.unsplash.com/photo-1564013799919-ab600027ffc6?w=800&q=80",
  loginImageAlt: "Luxury villa exterior",
  tagline: "Premium villa experiences in Romania.",
  primaryColor: "#4F46E5",
  faviconUrl: null,
};

const sunset: TenantBranding = {
  organizationId: "org_002",
  slug: "sunset",
  organizationName: "Sunset Apartments SRL",
  logoUrl: null,
  logoAltText: "Sunset Apartments",
  loginImageUrl:
    "https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?w=800&q=80",
  loginImageAlt: "Modern apartment building",
  tagline: "City living, redefined.",
  primaryColor: "#0EA5E9",
  faviconUrl: null,
};

// Keyed by both the spec ids (org_001/org_002) and the internal mock ids
// (org-1/org-2) so the hook resolves correctly for logged-in users too.
export const MOCK_BRANDING: Record<string, TenantBranding> = {
  org_001: vilaOana,
  "org-1": vilaOana,
  org_002: sunset,
  "org-2": sunset,
};

/** Lookup by URL slug (subdomain). */
export const BRANDING_BY_SLUG: Record<string, TenantBranding> = {
  [vilaOana.slug]: vilaOana,
  [sunset.slug]: sunset,
};

const LS_PREFIX = "branding-";
export const BRANDING_UPDATE_EVENT = "branding-update";

/** Hydrate any previously-saved overrides from localStorage. */
export function hydrateBrandingFromStorage() {
  if (typeof window === "undefined") return;
  for (const orgId of Object.keys(MOCK_BRANDING)) {
    const raw = localStorage.getItem(LS_PREFIX + orgId);
    if (!raw) continue;
    try {
      const parsed = JSON.parse(raw) as Partial<TenantBranding>;
      MOCK_BRANDING[orgId] = { ...MOCK_BRANDING[orgId], ...parsed };
      if (MOCK_BRANDING[orgId].slug) {
        BRANDING_BY_SLUG[MOCK_BRANDING[orgId].slug] = MOCK_BRANDING[orgId];
      }
    } catch {
      // ignore
    }
  }
}

/** Persist branding for one org and broadcast an update event. */
export function saveBranding(orgId: string, branding: TenantBranding) {
  MOCK_BRANDING[orgId] = branding;
  if (orgId === "org-1") MOCK_BRANDING["org_001"] = branding;
  if (orgId === "org_001") MOCK_BRANDING["org-1"] = branding;
  if (orgId === "org-2") MOCK_BRANDING["org_002"] = branding;
  if (orgId === "org_002") MOCK_BRANDING["org-2"] = branding;
  if (branding.slug) BRANDING_BY_SLUG[branding.slug] = branding;
  if (typeof window !== "undefined") {
    localStorage.setItem(LS_PREFIX + orgId, JSON.stringify(branding));
    window.dispatchEvent(new Event(BRANDING_UPDATE_EVENT));
  }
}

// Auto-hydrate on module load (no-op during SSR).
hydrateBrandingFromStorage();

