// Payloads of the server → client Socket.io events (mirror of api/CLAUDE.md §8).
import type { ListingStatus } from "@/types/listing.types";
import type { Message } from "@/types/message.types";
import type { OtaChannel } from "@/types/ota.types";

export type SessionTerminatedReason =
  "OVERRIDDEN" | "ADMIN" | "LOGOUT" | "PASSWORD_RESET" | "TOKEN_REUSE";

export interface SessionTerminatedPayload {
  sessionId: string;
  reason: SessionTerminatedReason;
}

/** `notification:new` — the raw `Notification` row (only the fields the UI reads are typed strictly). */
export interface NotificationNewPayload {
  id: string;
  organization_id: string | null;
  user_id: string;
  type: string;
  title: string;
  body: string | null;
  payload: unknown;
  readAt: string | null;
  created_at: string;
  updated_at: string;
}

export interface ListingStatusChangedPayload {
  listingId: string;
  from: ListingStatus;
  to: ListingStatus;
  reason?: string;
}

export interface SessionUpdatedPayload {
  sessionId: string;
  userId: string;
  organizationId: string | null;
  isActive: boolean;
}

export interface UserCountChangedPayload {
  organizationId: string;
  currentUserCount: number;
  maxUsers: number;
}

/** `ota:sync-state` — the `OtaSync` row. */
export type OtaSyncStatePayload = OtaChannel;

/** `booking:changed` — ids only (sent to the whole org); clients refetch. */
export interface BookingChangedPayload {
  bookingId: string;
  propertyId: string;
  action: "created" | "updated" | "cancelled";
}

/** `message:new` — sent to every participant of the thread (the sender's other tabs too). */
export interface MessageNewPayload {
  threadId: string;
  message: Message;
}

/** `message:read` — sent to the reader only (syncs their other tabs / badge). */
export interface MessageReadPayload {
  threadId: string;
  userId: string;
  lastReadAt: string;
}
