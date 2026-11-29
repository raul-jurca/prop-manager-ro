import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { io } from "socket.io-client";
import { toast } from "sonner";
import { refreshAccessToken, wsOrigin } from "@/lib/api-client";
import { useAuthSession } from "@/lib/auth-context";
import { clearAuthToken, getAuthToken, onAuthTokenChange, readTokenClaims } from "@/lib/auth-token";
import { isRealtimeEnabled, RealtimeConnection } from "@/lib/realtime/realtime-connection";
import { handleRealtimeEvent, type RealtimeEventContext } from "@/lib/realtime/realtime-events";
import { emitSessionTerminated } from "@/lib/session-events";
import { USE_MOCKS } from "@/lib/use-mocks";

/**
 * Keeps one Socket.io connection to the API's `/ws` gateway open for an
 * authenticated real-API session and applies the server pushes (see
 * `realtime-events.ts`). Renders nothing; a no-op in demo mode.
 */
export function RealtimeProvider() {
  const { status } = useAuthSession();
  const queryClient = useQueryClient();
  const enabled = isRealtimeEnabled(USE_MOCKS, status);

  useEffect(() => {
    if (!enabled) return;
    const ctx: RealtimeEventContext = {
      queryClient,
      getOwnSessionId: () => readTokenClaims(getAuthToken())?.sid ?? null,
      onSessionTerminated: () => {
        // Same as the api-client on a 401 SESSION_TERMINATED: the overlay and
        // the auth context listen to the event.
        clearAuthToken();
        emitSessionTerminated();
      },
      // Every open tab has its own socket: toast only in the one the user is looking at.
      onNotification: (row) => {
        if (document.visibilityState === "visible") toast(row.title);
      },
    };
    const connection = new RealtimeConnection({
      io,
      origin: wsOrigin(),
      getToken: getAuthToken,
      refresh: refreshAccessToken,
      onTokenChange: onAuthTokenChange,
      onEvent: (event, payload) => handleRealtimeEvent(event, payload, ctx),
    });
    connection.start();
    return () => connection.stop();
  }, [enabled, queryClient]);

  return null;
}
