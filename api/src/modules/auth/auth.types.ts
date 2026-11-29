import { OrgPlan, OrgStatus, Role } from "@prisma/client";
import { UserResponseDto } from "../users/users.mapper";

export interface AccessTokenPayload {
  sub: string;
  email: string;
  role: Role;
  organization_id: string | null;
  sid: string;
  type: "access";
  iat: number;
  exp: number;
}

export interface RefreshTokenPayload {
  sub: string;
  sid: string;
  jti: string;
  type: "refresh";
  iat: number;
  exp: number;
}

export interface ConfirmTokenPayload {
  sub: string;
  type: "session-override";
  iat: number;
  exp: number;
}

export interface PasswordResetTokenPayload {
  sub: string;
  jti: string;
  type: "password-reset";
  iat: number;
  exp: number;
}

export interface AuthSession {
  token: string;
  expiresAt: string;
}

/** Organization summary returned by `GET /api/auth/me` (no billing/contact secrets). */
export interface AuthOrganizationDto {
  id: string;
  name: string;
  cui: string;
  city: string;
  subdomain: string;
  plan: OrgPlan;
  status: OrgStatus;
}

/** `GET /api/auth/me` — the caller's own profile and organization (null for sysadmins). */
export interface AuthMeResponse {
  user: UserResponseDto;
  organization: AuthOrganizationDto | null;
}
