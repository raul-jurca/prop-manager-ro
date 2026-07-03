export type { User } from "@/data/mockData";
import type { Role } from "@/lib/roles";

export interface InviteUserDto {
  name: string;
  email: string;
  role: Role;
  organization_id: string;
}
