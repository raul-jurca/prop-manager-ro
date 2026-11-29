import { ForbiddenException } from "@nestjs/common";
import { ListingStatus, Role } from "@prisma/client";
import { AccessTokenPayload } from "../auth/auth.types";

/** Statuses at which the assigned agent can no longer edit a listing (content, photos, documents). */
export const AGENT_LOCKED_STATUSES: readonly ListingStatus[] = [
  ListingStatus.APPROVED,
  ListingStatus.LIVE,
  ListingStatus.SUSPENDED,
  ListingStatus.ARCHIVED,
];

export interface EditableListing {
  status: ListingStatus;
  assigned_agent_id: string;
}

/**
 * Who may edit a listing's content, photos and documents — shared by `PATCH /listings/:id`,
 * `DELETE /listings/:id/photos/:photoId` and the files endpoints. `SYSTEM_ADMINISTRATOR` and
 * `ORG_ADMIN` always; `AGENT` only when assigned and the status is not locked; anyone else 403.
 * The listing must already have been read through the tenant client (404 is the caller's job).
 */
export function assertCanEditListing(
  listing: EditableListing,
  user: Pick<AccessTokenPayload, "sub" | "role">,
): void {
  if (user.role === Role.SYSTEM_ADMINISTRATOR || user.role === Role.ORG_ADMIN) {
    return;
  }
  if (user.role !== Role.AGENT) {
    throw new ForbiddenException({
      code: "FORBIDDEN",
      message: "Your role cannot edit this listing.",
    });
  }
  if (listing.assigned_agent_id !== user.sub) {
    throw new ForbiddenException({
      code: "FORBIDDEN",
      message: "You are not assigned to this listing.",
    });
  }
  if (AGENT_LOCKED_STATUSES.includes(listing.status)) {
    throw new ForbiddenException({
      code: "FORBIDDEN",
      message: "This listing is locked for editing at its current stage.",
    });
  }
}
