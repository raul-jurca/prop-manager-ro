import { useCallback } from "react";
import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from "@tanstack/react-query";
import { listingsService } from "@/services/listings.service";
import { checklistPercent } from "@/lib/dashboard-rows";
import type {
  ChecklistItem,
  CreateListingDto,
  ListingStatus,
  UpdateListingDto,
} from "@/types/listing.types";

export const listingKeys = {
  all: (orgId?: string) => ["listings", { orgId: orgId ?? null }] as const,
  detail: (id: string) => ["listings", id] as const,
  checklist: (id: string) => ["listings", id, "checklist"] as const,
};

export function useListings(orgId?: string) {
  return useQuery({
    queryKey: listingKeys.all(orgId),
    queryFn: () => listingsService.getAll(orgId),
    staleTime: 5 * 60 * 1000,
  });
}

export function useListing(id: string) {
  return useQuery({
    queryKey: listingKeys.detail(id),
    queryFn: () => listingsService.getById(id),
    enabled: !!id,
  });
}

export function useListingChecklist(id: string) {
  return useQuery({
    queryKey: listingKeys.checklist(id),
    queryFn: () => listingsService.getChecklist(id),
    enabled: !!id,
  });
}

/**
 * Checklist completion (0–100) of several listings, keyed by listing id; ids
 * whose checklist has not loaded (or failed) are missing. Shares the cache of
 * `useListingChecklist`.
 */
export function useListingChecklistPercents(ids: readonly string[]): Record<string, number> {
  // A stable `combine` lets TanStack Query reuse the combined object until a
  // result (or `ids`) changes, so callers can memoize on it.
  const combine = useCallback(
    (results: UseQueryResult<ChecklistItem[]>[]) => {
      const out: Record<string, number> = {};
      results.forEach((r, i) => {
        if (r.data) out[ids[i]] = checklistPercent(r.data);
      });
      return out;
    },
    [ids],
  );
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: listingKeys.checklist(id),
      queryFn: () => listingsService.getChecklist(id),
      staleTime: 60_000,
    })),
    combine,
  });
}

function invalidateLists(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ["listings"] });
}

export function useCreateListing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: CreateListingDto) => listingsService.create(data),
    onSuccess: () => invalidateLists(qc),
  });
}

export function useUpdateListing() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateListingDto }) =>
      listingsService.update(id, data),
    onSuccess: (_data, { id }) => {
      invalidateLists(qc);
      qc.invalidateQueries({ queryKey: listingKeys.detail(id) });
    },
  });
}

export function useTransitionListingStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status, reason }: { id: string; status: ListingStatus; reason?: string }) =>
      listingsService.transitionStatus(id, status, reason),
    onSuccess: (_data, { status }) => {
      invalidateLists(qc);
      qc.invalidateQueries({ queryKey: ["approvals"] });
      // Any transition to LIVE queues the OTA push on the API.
      if (status === "LIVE") qc.invalidateQueries({ queryKey: ["ota"] });
    },
  });
}

/**
 * Agent submit (walks the status path to `PENDING_APPROVAL`). A 422
 * `CHECKLIST_INCOMPLETE` rejects with an `ApiError` whose `body.items` lists
 * the failing checklist items.
 */
export function useSubmitListingForApproval() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => listingsService.submitForApproval(id),
    // Settled, not success: a step can fail after earlier steps changed the status.
    onSettled: () => {
      invalidateLists(qc);
      qc.invalidateQueries({ queryKey: ["approvals"] });
    },
  });
}
