import { ListingStatus, Role } from "@prisma/client";

/**
 * Single source of truth for allowed Listing.status changes.
 * Verbatim mirror of api/CLAUDE.md §4 "VALID_TRANSITIONS".
 */
export const VALID_TRANSITIONS: Record<ListingStatus, ListingStatus[]> = {
  DRAFT: ["IN_PROGRESS", "ARCHIVED"],
  IN_PROGRESS: ["READY_FOR_APPROVAL", "DRAFT", "ARCHIVED"],
  READY_FOR_APPROVAL: ["PENDING_APPROVAL", "IN_PROGRESS"],
  PENDING_APPROVAL: ["APPROVED", "RETURNED_TO_AGENT"],
  APPROVED: ["LIVE", "SUSPENDED", "RETURNED_TO_AGENT"],
  LIVE: ["SUSPENDED", "ARCHIVED"],
  RETURNED_TO_AGENT: ["IN_PROGRESS"],
  SUSPENDED: ["APPROVED", "ARCHIVED"],
  ARCHIVED: [],
};

export function isValidTransition(from: ListingStatus, to: ListingStatus): boolean {
  return VALID_TRANSITIONS[from].includes(to);
}

export interface TransitionRule {
  roles: Role[];
  /** When true, an AGENT actor must be the listing's assigned_agent_id. */
  requiresAssignedAgent?: boolean;
}

/**
 * Role × transition matrix (api/CLAUDE.md §4). ORG_ADMIN and SYSTEM_ADMINISTRATOR
 * are handled as super-users in the state machine and are not enumerated here.
 */
export const TRANSITION_ROLES: Record<string, TransitionRule> = {
  "DRAFT->IN_PROGRESS": { roles: ["AGENT"], requiresAssignedAgent: true },
  "DRAFT->ARCHIVED": { roles: ["ORG_ADMIN"] },
  "IN_PROGRESS->READY_FOR_APPROVAL": { roles: ["AGENT"], requiresAssignedAgent: true },
  "IN_PROGRESS->DRAFT": { roles: ["AGENT"], requiresAssignedAgent: true },
  "IN_PROGRESS->ARCHIVED": { roles: ["ORG_ADMIN"] },
  "READY_FOR_APPROVAL->PENDING_APPROVAL": { roles: ["AGENT"], requiresAssignedAgent: true },
  "READY_FOR_APPROVAL->IN_PROGRESS": { roles: ["AGENT"], requiresAssignedAgent: true },
  "PENDING_APPROVAL->APPROVED": { roles: ["PUBLISHING_MANAGER"] },
  "PENDING_APPROVAL->RETURNED_TO_AGENT": { roles: ["PUBLISHING_MANAGER"] },
  "APPROVED->LIVE": { roles: ["PUBLISHING_MANAGER"] },
  "APPROVED->SUSPENDED": { roles: ["PUBLISHING_MANAGER"] },
  "APPROVED->RETURNED_TO_AGENT": { roles: ["PUBLISHING_MANAGER"] },
  "LIVE->SUSPENDED": { roles: ["PUBLISHING_MANAGER"] },
  "LIVE->ARCHIVED": { roles: ["ORG_ADMIN"] },
  "RETURNED_TO_AGENT->IN_PROGRESS": { roles: ["AGENT"], requiresAssignedAgent: true },
  "SUSPENDED->APPROVED": { roles: ["PUBLISHING_MANAGER"] },
  "SUSPENDED->ARCHIVED": { roles: ["ORG_ADMIN"] },
};

export function transitionRule(from: ListingStatus, to: ListingStatus): TransitionRule | undefined {
  return TRANSITION_ROLES[`${from}->${to}`];
}
