export type { User } from "@/data/mockData";
import type { Role } from "@/lib/roles";

export interface InviteUserDto {
  name: string;
  email: string;
  role: Role;
  organization_id: string;
}

/**
 * Profile edit body of `PATCH /users/:id`. Email, role, status and organization
 * are not editable here (role keeps `PATCH /users/:id/role`).
 */
export interface UpdateUserDto {
  name?: string;
  /** `null` clears the phone number. */
  phone?: string | null;
  mfaMethod?: "email" | "phone";
}
