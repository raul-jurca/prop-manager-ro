import { USE_MOCKS } from "@/lib/use-mocks";
import { apiClient } from "@/lib/api-client";
import { delay } from "@/lib/delay";
import { buildMockSessions } from "@/data/mock-sessions";
import { SIMULATION_TICK_MS, simulateSessionTicks } from "@/lib/session-simulation";
import { groupSessionsByUser } from "@/lib/session-list";
import type { ConcurrentSessionGroup, UserSession } from "@/types/session.types";

// Keep one in-memory snapshot so mutations (terminate) persist across calls.
let _cache: UserSession[] | null = null;
// When the demo simulation last advanced (ms epoch).
let _lastTickAt = 0;

/** Test hook: forget the demo snapshot so the next `getAll` starts from the seed again. */
export function resetMockSessions(): void {
  _cache = null;
  _lastTickAt = 0;
}

function snapshot(): UserSession[] {
  if (_cache === null) _cache = buildMockSessions();
  return _cache;
}

export const sessionsService = {
  async getAll(): Promise<UserSession[]> {
    if (USE_MOCKS) {
      await delay(200);
      // The first read returns the seed; later reads advance the demo by one
      // simulated tick per 30 s elapsed, so the list "breathes" on the page's
      // poll but not on an invalidation refetch or a quick Refresh.
      const now = Date.now();
      if (_cache === null) {
        _cache = buildMockSessions();
        _lastTickAt = now;
      } else {
        const ticks = Math.floor((now - _lastTickAt) / SIMULATION_TICK_MS);
        if (ticks > 0) {
          _cache = simulateSessionTicks(_cache, ticks, Math.random, new Date(now));
          _lastTickAt += ticks * SIMULATION_TICK_MS;
        }
      }
      return [..._cache];
    }
    return apiClient.get<UserSession[]>("/sessions");
  },

  async getConcurrent(): Promise<ConcurrentSessionGroup[]> {
    if (USE_MOCKS) {
      await delay(200);
      return groupSessionsByUser(snapshot()).filter((g) => g.sessionCount >= 2);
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
