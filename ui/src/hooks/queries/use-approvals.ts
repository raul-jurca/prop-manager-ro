import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { approvalsService } from "@/services/approvals.service";

export const approvalKeys = {
  queue: ["approvals", "queue"] as const,
};

export function useApprovalQueue() {
  return useQuery({
    queryKey: approvalKeys.queue,
    queryFn: () => approvalsService.getQueue(),
  });
}

/** A review decision changes the queue and every listing view. */
function invalidateAfterDecision(qc: ReturnType<typeof useQueryClient>, ota = false) {
  qc.invalidateQueries({ queryKey: ["approvals"] });
  qc.invalidateQueries({ queryKey: ["listings"] });
  if (ota) qc.invalidateQueries({ queryKey: ["ota"] });
}

export function useApproveListing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => approvalsService.approve(id),
    onSuccess: () => invalidateAfterDecision(qc),
  });
}

export function useReturnListing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      approvalsService.returnToAgent(id, reason),
    onSuccess: () => invalidateAfterDecision(qc),
  });
}

export function useSuspendListing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      approvalsService.suspend(id, reason),
    onSuccess: () => invalidateAfterDecision(qc),
  });
}

/** `APPROVED → LIVE`; the API queues the OTA push, so the OTA channels refresh too. */
export function usePublishListing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => approvalsService.publish(id),
    onSuccess: () => invalidateAfterDecision(qc, true),
  });
}
