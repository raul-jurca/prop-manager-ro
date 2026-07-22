import { MfaMethod, Role, User, UserStatus } from "@prisma/client";

/** Wire shape — must equal `../ui/src/data/mockData.ts` → `interface User` exactly. */
export interface UserResponseDto {
  id: string;
  name: string;
  email: string;
  role: Role;
  organization_id: string;
  avatar_initials: string;
  status: UserStatus;
  last_active?: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  avatarUrl: string | null;
  mfaMethod: MfaMethod;
  createdAt: string;
  lastLoginAt: string | null;
}

export function splitName(fullName: string): { firstName: string; lastName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return { firstName: "", lastName: "" };
  }
  const [firstName, ...rest] = parts;
  return { firstName, lastName: rest.join(" ") };
}

export function buildInitials(fullName: string): string {
  const initials = fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return initials || "??";
}

export class UsersMapper {
  static toResponse(user: User): UserResponseDto {
    return {
      id: user.id,
      name: `${user.firstName} ${user.lastName}`.trim(),
      email: user.email,
      role: user.role,
      organization_id: user.organization_id ?? "",
      avatar_initials: user.avatarInitials,
      status: user.status,
      last_active: user.lastActivityAt ? user.lastActivityAt.toISOString() : undefined,
      firstName: user.firstName,
      lastName: user.lastName,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      mfaMethod: user.mfaMethod,
      createdAt: user.created_at.toISOString(),
      lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
    };
  }
}
