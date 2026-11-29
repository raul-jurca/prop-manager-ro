import { ForbiddenException } from "@nestjs/common";
import { Role } from "@prisma/client";
import { ActiveSessionRow } from "./sessions.repository";
import { ConcurrentSessionGroupDto, UserSessionDto } from "./sessions.types";

export function toUserSessionDto(
  row: ActiveSessionRow,
  organizationNames: Map<string, string>,
  currentSessionId: string | null,
): UserSessionDto {
  return {
    sessionId: row.id,
    userId: row.user_id,
    userEmail: row.user.email,
    userName: `${row.user.firstName} ${row.user.lastName}`.trim(),
    userRole: row.user.role,
    organizationId: row.organization_id,
    organizationName: row.organization_id
      ? (organizationNames.get(row.organization_id) ?? null)
      : null,
    deviceType: row.deviceType,
    browser: row.browser,
    os: row.os,
    ipAddress: row.ipAddress,
    location: row.location,
    loginAt: row.loginAt.toISOString(),
    lastActivityAt: row.lastActivityAt.toISOString(),
    isCurrentSession: row.id === currentSessionId,
    isSuspicious: row.isSuspicious,
    suspiciousReason: row.suspiciousReason ?? undefined,
  };
}

export function groupConcurrentSessions(sessions: UserSessionDto[]): ConcurrentSessionGroupDto[] {
  const byUser = new Map<string, UserSessionDto[]>();
  for (const session of sessions) {
    const bucket = byUser.get(session.userId) ?? [];
    bucket.push(session);
    byUser.set(session.userId, bucket);
  }

  const groups: ConcurrentSessionGroupDto[] = [];
  for (const [userId, bucket] of byUser) {
    if (bucket.length < 2) {
      continue;
    }
    const first = bucket[0];
    groups.push({
      userId,
      userEmail: first.userEmail,
      userName: first.userName,
      userRole: first.userRole,
      organizationName: first.organizationName,
      sessionCount: bucket.length,
      sessions: bucket,
      isFlagged: bucket.some((session) => session.isSuspicious),
    });
  }
  return groups;
}

export function assertCanTerminateSession(
  caller: { sub: string; role: Role },
  session: { user_id: string },
): void {
  if (caller.role === "SYSTEM_ADMINISTRATOR") {
    return;
  }
  if (session.user_id === caller.sub) {
    return;
  }
  throw new ForbiddenException({
    code: "FORBIDDEN",
    message: "You may only terminate your own session.",
  });
}
