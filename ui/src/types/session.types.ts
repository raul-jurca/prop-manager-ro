import type { Role } from "@/lib/roles";

export interface UserSession {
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

export interface ConcurrentSessionGroup {
  userId: string;
  userEmail: string;
  userName: string;
  userRole: Role;
  organizationName: string | null;
  sessionCount: number;
  sessions: UserSession[];
  isFlagged: boolean;
}
