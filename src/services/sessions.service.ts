import { USE_MOCKS } from "@/lib/use-mocks";
import { apiClient } from "@/lib/api-client";
import { delay } from "@/lib/delay";
import { buildMockSessions } from "@/data/mock-sessions";
import type { ConcurrentSessionGroup, UserSession } from "@/types/session.types";

// Keep one in-memory snapshot so mutations (terminate) persist across calls.
let _cache: UserSession[] | null = null;

function snapshot(): UserSession[] {
  if (_cache === null) _cache = buildMockSessions();
  return _cache;
}

function groupConcurrent(list: UserSession[]): ConcurrentSessionGroup[] {
  const byUser = new Map<string, UserSession[]>();
  for (const s of list) {
    const arr = byUser.get(s.userId) ?? [];
    arr.push(s);
    byUser.set(s.userId, arr);
  }
  return Array.from(byUser.entries())
    .filter(([, arr]) => arr.length >= 2)
    .map(([userId, arr]) => {
      const first = arr[0];
      return {
        userId,
        userEmail: first.userEmail,
        userName: first.userName,
        userRole: first.userRole,
        organizationName: first.organizationName,
        sessionCount: arr.length,
        sessions: arr,
        isFlagged: arr.some((s) => s.isSuspicious),
      };
    });
}

export const sessionsService = {
  async getAll(): Promise<UserSession[]> {
    if (USE_MOCKS) {
      await delay(200);
      return [...snapshot()];
    }
    return apiClient.get<UserSession[]>("/sessions");
  },

  async getConcurrent(): Promise<ConcurrentSessionGroup[]> {
    if (USE_MOCKS) {
      await delay(200);
      return groupConcurrent(snapshot());
    }
    return apiClient.get<ConcurrentSessionGroup[]>("/sessions/concurrent");
  },

  async terminate(sessionId: string): Promise<void> {
    if (USE_MOCKS) {
      await delay(200);
      _cache = snapshot().filter((s) => s.sessionId !== sessionId);
      return;
    }
    return apiClient.delete<void>(`/sessions/${sessionId}`);
  },

  async terminateAll(userId: string): Promise<void> {
    if (USE_MOCKS) {
      await delay(300);
      _cache = snapshot().filter((s) => s.userId !== userId);
      return;
    }
    return apiClient.delete<void>(`/sessions/user/${userId}`);
  },

  async notifyUser(userId: string): Promise<void> {
    if (USE_MOCKS) {
      await delay(300);
      return;
    }
    return apiClient.post<void>(`/sessions/user/${userId}/notify`, {});
  },
};
