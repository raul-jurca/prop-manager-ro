export interface TenantBranding {
  organizationId: string;
  /** URL slug used as subdomain (e.g. "vila-oana" -> vila-oana.localhost) */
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
