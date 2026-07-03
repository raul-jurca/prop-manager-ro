import { USE_MOCKS } from "@/lib/use-mocks";
import { apiClient, ApiError } from "@/lib/api-client";
import { delay } from "@/lib/delay";
import {
  deleteSystemOrganization,
  getSystemOrganizations,
  upsertSystemOrganization,
} from "@/data/mock-system-organizations";
import type {
  CreateOrganizationDto,
  SystemOrganization,
} from "@/types/organization.types";

export const organizationsService = {
  async getAll(): Promise<SystemOrganization[]> {
    if (USE_MOCKS) {
      await delay(200);
      return [...getSystemOrganizations()];
    }
    return apiClient.get<SystemOrganization[]>("/organizations");
  },

  async getById(id: string): Promise<SystemOrganization> {
    if (USE_MOCKS) {
      await delay(150);
      const org = getSystemOrganizations().find((o) => o.id === id);
      if (!org) throw new ApiError(404, "Organization not found");
      return org;
    }
    return apiClient.get<SystemOrganization>(`/organizations/${id}`);
  },

  async create(data: CreateOrganizationDto): Promise<SystemOrganization> {
    if (USE_MOCKS) {
      await delay(400);
      const created: SystemOrganization = {
        ...data,
        id: `sysorg_${Date.now()}`,
        createdAt: new Date().toISOString().slice(0, 10),
      };
      upsertSystemOrganization(created);
      return created;
    }
    return apiClient.post<SystemOrganization>("/organizations", data);
  },

  async update(
    id: string,
    data: Partial<CreateOrganizationDto>,
  ): Promise<SystemOrganization> {
    if (USE_MOCKS) {
      await delay(300);
      const current = getSystemOrganizations().find((o) => o.id === id);
      if (!current) throw new ApiError(404, "Organization not found");
      const next = { ...current, ...data };
      upsertSystemOrganization(next);
      return next;
    }
    return apiClient.patch<SystemOrganization>(`/organizations/${id}`, data);
  },

  async upsert(org: SystemOrganization): Promise<SystemOrganization> {
    if (USE_MOCKS) {
      await delay(300);
      upsertSystemOrganization(org);
      return org;
    }
    return apiClient.put<SystemOrganization>(`/organizations/${org.id}`, org);
  },

  async delete(id: string): Promise<void> {
    if (USE_MOCKS) {
      await delay(300);
      deleteSystemOrganization(id);
      return;
    }
    return apiClient.delete<void>(`/organizations/${id}`);
  },
};
