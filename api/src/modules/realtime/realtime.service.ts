import { Injectable, Logger } from "@nestjs/common";
import type { Server } from "socket.io";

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
    if (!this.server) {
      this.logger.warn(`emit "${event}" to user:${userId} dropped — server not bound`);
      return;
    }
    this.server.to(`user:${userId}`).emit(event, payload);
  }

  emitToOrg(organizationId: string, event: string, payload: unknown): void {
    if (!this.server) {
      this.logger.warn(`emit "${event}" to org:${organizationId} dropped — server not bound`);
      return;
    }
    this.server.to(`org:${organizationId}`).emit(event, payload);
  }

  emitSessionTerminated(
    userId: string,
    data: { sessionId: string; reason: "OVERRIDDEN" | "ADMIN" | "LOGOUT" },
  ): void {
    this.emitToUser(userId, "session:terminated", data);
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

  emitSessionUpdated(scope: { userId?: string; organizationId?: string }, session: unknown): void {
    if (scope.organizationId) {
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
}
