// Owns the one Socket.io connection of an authenticated tab. Framework-free so it
// can be unit-tested with a fake socket: the `io` factory, the token accessors and
// the token-change subscription are all injected.
import type { ManagerOptions, SocketOptions } from "socket.io-client";

/** The slice of the socket.io-client `Socket` this class uses. */
export interface RealtimeSocket {
  connect(): unknown;
  disconnect(): unknown;
  on(event: "disconnect", listener: (reason: string) => void): unknown;
  onAny(listener: (event: string, ...args: unknown[]) => void): unknown;
  offAny(): unknown;
  off(): unknown;
}

export type RealtimeSocketOptions = Partial<ManagerOptions & SocketOptions>;
export type RealtimeSocketFactory = (origin: string, opts: RealtimeSocketOptions) => RealtimeSocket;

export interface RealtimeConnectionOptions {
  io: RealtimeSocketFactory;
  /** Server origin, e.g. `http://localhost:7003` (the socket path is `/ws`). */
  origin: string;
  getToken: () => string | null;
  /** `refreshAccessToken` — resolves to the new token, or null when the session is gone. */
  refresh: (staleToken: string) => Promise<string | null>;
  /** Subscribes to access-token changes (`onAuthTokenChange`); returns the unsubscribe. */
  onTokenChange: (cb: (token: string | null) => void) => () => void;
  onEvent: (event: string, payload: unknown) => void;
}

/** socket.io's disconnect reason when the server dropped the socket (no auto-reconnect). */
const SERVER_DISCONNECT = "io server disconnect";
/** The gateway emits `error { message }` right before dropping a socket it refused. */
const HANDSHAKE_ERROR_EVENT = "error";
/** Wait before re-trying after a refresh that never reached the API (network error). */
export const REALTIME_RETRY_MS = 10_000;

export class RealtimeConnection {
  private socket: RealtimeSocket | null = null;
  private unsubscribe: (() => void) | null = null;
  /** The token the socket is (or was last) connected with. */
  private connectedToken: string | null = null;
  /** The stale token a refresh was already attempted for (one attempt per token). */
  private refreshedFor: string | null = null;
  /** The server refused the current handshake (expired token / terminated session). */
  private rejected = false;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly opts: RealtimeConnectionOptions) {}

  start(): void {
    if (this.socket) return;
    const { io, origin, getToken } = this.opts;
    const socket = io(origin, {
      path: "/ws",
      transports: ["websocket"],
      withCredentials: true,
      autoConnect: false,
      // The function form makes every (re)connect send the current token.
      auth: (cb) => cb({ token: getToken() }),
    });
    socket.onAny((event, payload) => {
      if (event === HANDSHAKE_ERROR_EVENT) this.rejected = true;
      this.opts.onEvent(event, payload);
    });
    socket.on("disconnect", (reason) => this.onDisconnect(reason));
    this.socket = socket;
    this.unsubscribe = this.opts.onTokenChange((token) => this.onTokenChange(token));

    this.connectedToken = getToken();
    if (this.connectedToken) socket.connect();
  }

  stop(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.clearRetry();
    const socket = this.socket;
    this.socket = null;
    this.connectedToken = null;
    if (!socket) return;
    socket.offAny();
    socket.off();
    socket.disconnect();
  }

  private onTokenChange(token: string | null): void {
    const socket = this.socket;
    if (!socket) return;
    if (!token) {
      this.connectedToken = null;
      socket.disconnect();
      return;
    }
    if (token === this.connectedToken) return;
    this.reconnect(socket, token);
  }

  private reconnect(socket: RealtimeSocket, token: string): void {
    this.connectedToken = token;
    // Re-handshake with the new token.
    socket.disconnect();
    socket.connect();
  }

  private onDisconnect(reason: string): void {
    const rejected = this.rejected;
    this.rejected = false;
    // Transport drops reconnect on their own. A server drop without a handshake
    // error is a session the server ended (logout, override, admin): the
    // `session:terminated` event handles it, and a refresh would only fail.
    if (reason !== SERVER_DISCONNECT || !rejected) return;
    const stale = this.connectedToken;
    if (!stale || this.refreshedFor === stale) return;
    this.refreshedFor = stale;
    const afterRefresh = (token: string | null) => {
      const socket = this.socket;
      if (!socket) return;
      // A successful refresh normally reconnects through the token-change
      // channel already; this covers a token taken over from another tab.
      if (token) {
        if (token !== this.connectedToken) this.reconnect(socket, token);
        return;
      }
      // A failed refresh clears the token (the api-client raised
      // unauthenticated / terminated). If the token is still there, the refresh
      // never reached the API: try the handshake again later.
      if (this.opts.getToken() === stale) this.scheduleRetry(socket, stale);
    };
    this.opts.refresh(stale).then(afterRefresh, () => afterRefresh(null));
  }

  private scheduleRetry(socket: RealtimeSocket, stale: string): void {
    this.clearRetry();
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.socket !== socket || this.opts.getToken() !== stale) return;
      this.refreshedFor = null;
      socket.connect();
    }, REALTIME_RETRY_MS);
  }

  private clearRetry(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }
}

/** A socket is opened only against the real API, for an authenticated session (never in demo mode). */
export function isRealtimeEnabled(useMocks: boolean, status: string): boolean {
  return !useMocks && status === "authenticated";
}
