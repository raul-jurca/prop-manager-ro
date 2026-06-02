import { USE_MOCKS } from "@/lib/use-mocks";
import { apiClient, ApiError } from "@/lib/api-client";
import { delay } from "@/lib/delay";
import { addProperty, properties } from "@/data/mockData";
import type {
  CreatePropertyDto,
  Property,
  UpdatePropertyDto,
} from "@/types/property.types";

export const propertiesService = {
  async getAll(orgId?: string): Promise<Property[]> {
    if (USE_MOCKS) {
      await delay(200);
      return orgId
        ? properties.filter((p) => p.organization_id === orgId)
        : [...properties];
    }
    const qs = orgId ? `?organizationId=${encodeURIComponent(orgId)}` : "";
    return apiClient.get<Property[]>(`/properties${qs}`);
  },

  async getById(id: string): Promise<Property> {
    if (USE_MOCKS) {
      await delay(150);
      const found = properties.find((p) => p.id === id);
      if (!found) throw new ApiError(404, "Property not found");
      return found;
    }
    return apiClient.get<Property>(`/properties/${id}`);
  },

  async create(data: CreatePropertyDto): Promise<Property> {
    if (USE_MOCKS) {
      await delay(400);
      return addProperty(data);
    }
    return apiClient.post<Property>("/properties", data);
  },

  async update(id: string, data: UpdatePropertyDto): Promise<Property> {
    if (USE_MOCKS) {
      await delay(300);
      const idx = properties.findIndex((p) => p.id === id);
      if (idx === -1) throw new ApiError(404, "Property not found");
      properties[idx] = { ...properties[idx], ...data };
      return properties[idx];
    }
    return apiClient.patch<Property>(`/properties/${id}`, data);
  },
};
