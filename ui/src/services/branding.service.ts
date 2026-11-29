import { USE_MOCKS } from "@/lib/use-mocks";
import { apiClient } from "@/lib/api-client";
import { delay } from "@/lib/delay";
import { toBrandingPatch } from "@/lib/organization-payload";
import {
  BRANDING_BY_SLUG,
  DEFAULT_BRANDING,
  MOCK_BRANDING,
  saveBranding,
} from "@/data/mock-branding";
import type { TenantBranding } from "@/types/tenant-branding.types";

export const brandingService = {
  async getByOrgId(orgId: string): Promise<TenantBranding> {
    if (USE_MOCKS) {
      await delay(120);
      return MOCK_BRANDING[orgId] ?? { ...DEFAULT_BRANDING, organizationId: orgId };
    }
    return apiClient.get<TenantBranding>(`/branding/${orgId}`);
  },

  /** Public, pre-login lookup by tenant slug; an unknown slug yields the default branding. */
  async getBySlug(slug: string): Promise<TenantBranding> {
    if (USE_MOCKS) {
      await delay(80);
      return BRANDING_BY_SLUG[slug] ?? DEFAULT_BRANDING;
    }
    return apiClient.get<TenantBranding>(`/branding/by-slug/${encodeURIComponent(slug)}`);
  },

  async update(orgId: string, data: TenantBranding): Promise<TenantBranding> {
    if (USE_MOCKS) {
      await delay(300);
      saveBranding(orgId, data);
      return data;
    }
    return apiClient.patch<TenantBranding>(`/branding/${orgId}`, toBrandingPatch(data));
  },
};
