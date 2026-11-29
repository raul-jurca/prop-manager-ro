import { Role } from "@prisma/client";

/** Exact mirror of ../ui/src/types/session.types.ts → UserSession. */
export interface UserSessionDto {
  sessionId: string;
  userId: string;
  userEmail: string;
  userName: string;
  userRole: Role;
  organizationId: string | null;
  organizationName: string | null;
  deviceType: "desktop" | "tablet" | "mobile";
  browser: string;
  os: string;
  ipAddress: string;
  location: string;
  loginAt: string;
  lastActivityAt: string;
  isCurrentSession: boolean;
  isSuspicious: boolean;
  suspiciousReason?: string;
}

/** Exact mirror of ../ui/src/types/session.types.ts → ConcurrentSessionGroup. */
export interface ConcurrentSessionGroupDto {
  userId: string;
  userEmail: string;
  userName: string;
  userRole: Role;
  organizationName: string | null;
  sessionCount: number;
  sessions: UserSessionDto[];
  isFlagged: boolean;
}
