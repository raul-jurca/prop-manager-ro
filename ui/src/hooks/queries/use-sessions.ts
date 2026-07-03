import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { sessionsService } from "@/services/sessions.service";

export const sessionKeys = {
  all: ["sessions"] as const,
  concurrent: ["sessions", "concurrent"] as const,
};

export function useSessions() {
  return useQuery({
    queryKey: sessionKeys.all,
    queryFn: () => sessionsService.getAll(),
    staleTime: 30_000,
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
