export type { Property, PropertyStatus, PropertyType } from "@/data/mockData";
import type { Property } from "@/data/mockData";

export type CreatePropertyDto = Omit<Property, "id" | "status" | "thumbnail_url">;
export type UpdatePropertyDto = Partial<Omit<Property, "id">>;
