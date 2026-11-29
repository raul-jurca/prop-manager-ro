import { Injectable, Logger } from "@nestjs/common";
import type { Server } from "socket.io";
import type { MessageResponse } from "../messages/messages.mapper";

/** Why a session ended — the `reason` of `session:terminated` (api/CLAUDE.md §8). */
export type SessionTerminatedReason =
  "OVERRIDDEN" | "ADMIN" | "LOGOUT" | "PASSWORD_RESET" | "TOKEN_REUSE";

/** `session:updated` payload — clients only use it to re-fetch the session list. */
export interface SessionUpdatedPayload {
  sessionId: string;
  userId: string;
  organizationId: string | null;
  isActive: boolean;
}

/** Identifies a session in the session-lifecycle emit helpers. */
export type SessionRef = Omit<SessionUpdatedPayload, "isActive">;

/** `booking:changed` payload — ids only; clients refetch bookings / reports. */
export interface BookingChangedPayload {
  bookingId: string;
  propertyId: string;
  action: "created" | "updated" | "cancelled";
}

/** `message:new` payload — the full message, sent to every participant of the thread. */
export interface MessageNewPayload {
  threadId: string;
  message: MessageResponse;
}

/** `message:read` payload — sent to the reader's own sockets (other tabs, unread badge). */
export interface MessageReadPayload {
  threadId: string;
  userId: string;
  lastReadAt: string;
}

/** Room every SYSTEM_ADMINISTRATOR socket joins (global session monitoring). */
export const SYSTEM_ROOM = "system";

export const sessionRoom = (sessionId: string): string => `session:${sessionId}`;

/**
 * Broadcasts the real-time events defined in api/CLAUDE.md §8. The Socket.io
 * `Server` is injected at runtime by RealtimeGateway.afterInit → setServer.
 * All helpers no-op silently until the server is bound (e.g. before the HTTP
 * server has started, or in unit tests that never bind a server).
 */
@Injectable()
export class RealtimeService {
  private readonly logger = new Logger(RealtimeService.name);
  private server: Server | null = null;

  setServer(server: Server): void {
    this.server = server;
  }

  emitToUser(userId: string, event: string, payload: unknown): void {
    this.emitToRoom(`user:${userId}`, event, payload);
  }

  emitToOrg(organizationId: string, event: string, payload: unknown): void {
    this.emitToRoom(`org:${organizationId}`, event, payload);
  }

  emitToSystem(event: string, payload: unknown): void {
    this.emitToRoom(SYSTEM_ROOM, event, payload);
  }

  /** Force-closes every socket opened with the given session's access token. */
  disconnectSession(sessionId: string): void {
    if (!this.server) {
      return;
    }
    this.server.in(sessionRoom(sessionId)).disconnectSockets(true);
  }

  /**
   * Tells the user's sockets that `sessionId` ended (clients act only on their own sid),
   * then drops that session's sockets so a terminated session cannot keep listening.
   */
  emitSessionTerminated(
    userId: string,
    data: { sessionId: string; reason: SessionTerminatedReason },
  ): void {
    this.emitToUser(userId, "session:terminated", data);
    this.disconnectSession(data.sessionId);
  }

  /** A session started: `session:updated` (active) to the system room. */
  emitSessionStarted(session: SessionRef): void {
    this.emitSessionUpdated({ system: true }, { ...session, isActive: true });
  }

  /**
   * A session ended: `session:terminated` to its user (then its sockets are dropped) and
   * `session:updated` (inactive) to the system room. Call only after the change committed.
   */
  emitSessionEnded(session: SessionRef, reason: SessionTerminatedReason): void {
    this.emitSessionTerminated(session.userId, { sessionId: session.sessionId, reason });
    this.emitSessionUpdated({ system: true }, { ...session, isActive: false });
  }

  emitNotificationNew(userId: string, notification: unknown): void {
    this.emitToUser(userId, "notification:new", notification);
  }

  emitListingStatusChanged(
    organizationId: string,
    data: { listingId: string; from: string; to: string; reason?: string },
  ): void {
    this.emitToOrg(organizationId, "listing:status-changed", data);
  }

  emitSessionUpdated(
    scope: { system?: true; userId?: string; organizationId?: string },
    session: SessionUpdatedPayload,
  ): void {
    if (scope.system) {
      this.emitToSystem("session:updated", session);
    } else if (scope.organizationId) {
      this.emitToOrg(scope.organizationId, "session:updated", session);
    } else if (scope.userId) {
      this.emitToUser(scope.userId, "session:updated", session);
    }
  }

  emitUserCountChanged(
    organizationId: string,
    data: { organizationId: string; currentUserCount: number; maxUsers: number },
  ): void {
    this.emitToOrg(organizationId, "org:user-count-changed", data);
  }

  emitOtaSyncState(organizationId: string, otaSync: unknown): void {
    this.emitToOrg(organizationId, "ota:sync-state", otaSync);
  }

  /** A booking was created / updated / cancelled: `booking:changed` to the org room. */
  emitBookingChanged(organizationId: string, payload: BookingChangedPayload): void {
    this.emitToOrg(organizationId, "booking:changed", payload);
  }

  /** A message was sent: `message:new` to `user:{id}` of every participant (sender included). */
  emitMessageNew(participantIds: readonly string[], payload: MessageNewPayload): void {
    for (const userId of new Set(participantIds)) {
      this.emitToUser(userId, "message:new", payload);
    }
  }

  /** A thread was marked read: `message:read` to the reader's own sockets only. */
  emitMessageRead(userId: string, payload: MessageReadPayload): void {
    this.emitToUser(userId, "message:read", payload);
  }

  private emitToRoom(room: string, event: string, payload: unknown): void {
    if (!this.server) {
      this.logger.warn(`emit "${event}" to ${room} dropped — server not bound`);
      return;
    }
    this.server.to(room).emit(event, payload);
  }
}
