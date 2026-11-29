import type { ListingStatus } from "@/types/listing.types";

/** Minimum reason lengths the API enforces (`POST /approvals/:id/return|suspend`). */
export const RETURN_REASON_MIN = 20;
export const SUSPEND_REASON_MIN = 10;

/**
 * Post-approval statuses the manager still acts on from the review page
 * (publish, suspend, reinstate) — listed under the approval queue.
 */
export const MANAGED_STATUSES: readonly ListingStatus[] = ["APPROVED", "LIVE", "SUSPENDED"];

export interface ReviewActions {
  approve: boolean;
  return: boolean;
  suspend: boolean;
  publish: boolean;
}

/**
 * Which publishing-manager actions are legal from `status` (mirrors the API
 * state machine: `PENDING_APPROVAL|SUSPENDED → APPROVED`,
 * `PENDING_APPROVAL|APPROVED → RETURNED_TO_AGENT`, `APPROVED|LIVE → SUSPENDED`,
 * `APPROVED → LIVE`).
 */
export function reviewActions(status: ListingStatus): ReviewActions {
  return {
    approve: status === "PENDING_APPROVAL" || status === "SUSPENDED",
    return: status === "PENDING_APPROVAL" || status === "APPROVED",
    suspend: status === "APPROVED" || status === "LIVE",
    publish: status === "APPROVED",
  };
}
