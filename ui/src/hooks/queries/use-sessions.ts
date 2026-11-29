import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { sessionsService } from "@/services/sessions.service";

export const sessionKeys = {
  all: ["sessions"] as const,
  concurrent: ["sessions", "concurrent"] as const,
};

/** `/system/sessions` polls on this interval (the mock advances its simulation on each read). */
export const SESSIONS_POLL_INTERVAL_MS = 30_000;

export function useSessions() {
  return useQuery({
    queryKey: sessionKeys.all,
    queryFn: () => sessionsService.getAll(),
    staleTime: SESSIONS_POLL_INTERVAL_MS,
    refetchInterval: SESSIONS_POLL_INTERVAL_MS,
  });
}

export function useConcurrentSessions() {
  return useQuery({
    queryKey: sessionKeys.concurrent,
    queryFn: () => sessionsService.getConcurrent(),
    staleTime: 30_000,
  });
}

function invalidate(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ["sessions"] });
}

export function useTerminateSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) => sessionsService.terminate(sessionId),
    onSuccess: () => invalidate(qc),
  });
}

export function useTerminateAllSessions() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) => sessionsService.terminateAll(userId),
    onSuccess: () => invalidate(qc),
  });
}

export function useNotifyUser() {
  return useMutation({
    mutationFn: (userId: string) => sessionsService.notifyUser(userId),
  });
}
