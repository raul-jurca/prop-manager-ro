// Pure mapping of server → client Socket.io events to client effects (query
// invalidation, session termination, notification toast). No socket here — see
// realtime-connection.ts. Malformed payloads are ignored, never thrown on.
import type { QueryClient } from "@tanstack/react-query";
import { invalidateMessageThread } from "@/hooks/queries/use-messages";
import { orgKeys } from "@/hooks/queries/use-organizations";
import type { SystemOrganization } from "@/types/organization.types";
import type {
  ListingStatusChangedPayload,
  NotificationNewPayload,
  SessionTerminatedPayload,
  UserCountChangedPayload,
} from "@/types/realtime.types";

export interface RealtimeEventContext {
  queryClient: QueryClient;
  /** The `sid` claim of the stored access token, or null when there is none. */
  getOwnSessionId: () => string | null;
  /** This tab's session was ended server-side (override, admin, password reset, …). */
  onSessionTerminated: () => void;
  onNotification?: (row: NotificationNewPayload) => void;
}

type Payload = Record<string, unknown>;

function isObject(value: unknown): value is Payload {
  return typeof value === "object" && value !== null;
}

function hasStrings(value: Payload, ...keys: string[]): boolean {
  return keys.every((key) => typeof value[key] === "string");
}

function invalidate(ctx: RealtimeEventContext, ...prefixes: string[]): void {
  for (const prefix of prefixes) void ctx.queryClient.invalidateQueries({ queryKey: [prefix] });
}

export function handleRealtimeEvent(
  event: string,
  payload: unknown,
  ctx: RealtimeEventContext,
): void {
  if (!isObject(payload)) return;
  switch (event) {
    case "session:terminated": {
      if (!hasStrings(payload, "sessionId", "reason")) return;
      const { sessionId, reason } = payload as unknown as SessionTerminatedPayload;
      // The tab that logged out already cleared itself.
      if (reason === "LOGOUT") return;
      // Sent to every socket of the user: act only for this tab's own session.
      const own = ctx.getOwnSessionId();
      if (own && own === sessionId) ctx.onSessionTerminated();
      return;
    }
    case "notification:new": {
      if (!hasStrings(payload, "id", "title")) return;
      invalidate(ctx, "notifications");
      ctx.onNotification?.(payload as unknown as NotificationNewPayload);
      return;
    }
    case "listing:status-changed": {
      if (!hasStrings(payload, "listingId", "from", "to")) return;
      const { from, to } = payload as unknown as ListingStatusChangedPayload;
      invalidate(ctx, "listings", "approvals");
      if (from === "LIVE" || to === "LIVE") invalidate(ctx, "ota");
      return;
    }
    case "session:updated":
      if (!hasStrings(payload, "sessionId")) return;
      invalidate(ctx, "sessions");
      return;
    case "org:user-count-changed": {
      const { organizationId, currentUserCount, maxUsers } =
        payload as Partial<UserCountChangedPayload>;
      if (
        typeof organizationId !== "string" ||
        typeof currentUserCount !== "number" ||
        typeof maxUsers !== "number"
      ) {
        return;
      }
      ctx.queryClient.setQueryData<SystemOrganization>(orgKeys.limits(organizationId), (old) =>
        old ? { ...old, currentUserCount, maxUsers } : old,
      );
      invalidate(ctx, "organizations", "users");
      return;
    }
    case "ota:sync-state":
      invalidate(ctx, "ota");
      return;
    case "booking:changed":
      if (!hasStrings(payload, "bookingId")) return;
      invalidate(ctx, "bookings", "reports");
      return;
    case "message:new":
    case "message:read":
      if (!hasStrings(payload, "threadId")) return;
      invalidateMessageThread(ctx.queryClient, payload.threadId as string, {
        messages: event === "message:new",
      });
      return;
    default:
      return;
  }
}
