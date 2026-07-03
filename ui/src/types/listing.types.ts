export type { Listing, ListingStatus } from "@/data/mockData";
import type { Listing } from "@/data/mockData";

export type CreateListingDto = Omit<Listing, "id" | "updated_at">;
export type UpdateListingDto = Partial<CreateListingDto>;

export interface ChecklistItem {
  id: string;
  label: string;
  done: boolean;
}
