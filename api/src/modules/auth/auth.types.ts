import { Role } from "@prisma/client";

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
