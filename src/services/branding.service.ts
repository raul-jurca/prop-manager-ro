import { USE_MOCKS } from "@/lib/use-mocks";
import { apiClient } from "@/lib/api-client";
import { delay } from "@/lib/delay";
import {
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

  async update(orgId: string, data: TenantBranding): Promise<TenantBranding> {
    if (USE_MOCKS) {
      await delay(300);
      saveBranding(orgId, data);
      return data;
    }
    return apiClient.put<TenantBranding>(`/branding/${orgId}`, data);
  },
};
