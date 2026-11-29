import type { ConcurrentSessionGroup, UserSession } from "@/types/session.types";

/**
 * Groups sessions per user, in first-seen order. A group is flagged when the
 * user has concurrent sessions (2+) and at least one of them is suspicious.
 */
export function groupSessionsByUser(list: readonly UserSession[]): ConcurrentSessionGroup[] {
  const byUser = new Map<string, UserSession[]>();
  for (const s of list) {
    const arr = byUser.get(s.userId) ?? [];
    arr.push(s);
    byUser.set(s.userId, arr);
  }
  return Array.from(byUser, ([userId, sessions]) => {
    const first = sessions[0];
    return {
      userId,
      userEmail: first.userEmail,
      userName: first.userName,
      userRole: first.userRole,
      organizationName: first.organizationName,
      sessionCount: sessions.length,
      sessions,
      isFlagged: sessions.length >= 2 && sessions.some((s) => s.isSuspicious),
    };
  });
}

/** Ids of the suspicious sessions in `list`. */
export function suspiciousIds(list: readonly UserSession[]): Set<string> {
  return new Set(list.filter((s) => s.isSuspicious).map((s) => s.sessionId));
}

/**
 * Sessions that are suspicious now but were not in the previous poll's
 * suspicious set — new sessions as well as existing ones that got flagged.
 */
export function newSuspiciousSessions(
  previousSuspiciousIds: ReadonlySet<string>,
  list: readonly UserSession[],
): UserSession[] {
  return list.filter((s) => s.isSuspicious && !previousSuspiciousIds.has(s.sessionId));
}
