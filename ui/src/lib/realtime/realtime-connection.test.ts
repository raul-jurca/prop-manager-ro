import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  isRealtimeEnabled,
  REALTIME_RETRY_MS,
  RealtimeConnection,
  type RealtimeSocket,
  type RealtimeSocketOptions,
} from "@/lib/realtime/realtime-connection";

class FakeSocket implements RealtimeSocket {
  connect = vi.fn();
  disconnect = vi.fn();
  offAny = vi.fn(() => {
    this.anyListeners = [];
  });
  off = vi.fn(() => {
    this.disconnectListeners = [];
  });
  anyListeners: Array<(event: string, ...args: unknown[]) => void> = [];
  disconnectListeners: Array<(reason: string) => void> = [];

  on(_event: "disconnect", listener: (reason: string) => void) {
    this.disconnectListeners.push(listener);
  }
  onAny(listener: (event: string, ...args: unknown[]) => void) {
    this.anyListeners.push(listener);
  }
  serverEmit(event: string, payload: unknown) {
    this.anyListeners.forEach((l) => l(event, payload));
  }
  dropped(reason: string) {
    this.disconnectListeners.forEach((l) => l(reason));
  }
  /** The gateway refusing the handshake: `error { message }`, then a server disconnect. */
  rejected(message = "UNAUTHENTICATED") {
    this.serverEmit("error", { message });
    this.dropped("io server disconnect");
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("RealtimeConnection", () => {
  let socket: FakeSocket;
  let io: ReturnType<typeof vi.fn>;
  let token: string | null;
  let tokenListeners: Set<(token: string | null) => void>;
  let unsubscribe: ReturnType<typeof vi.fn>;
  let refresh: ReturnType<typeof vi.fn>;
  let onEvent: ReturnType<typeof vi.fn>;

  function changeToken(next: string | null) {
    token = next;
    tokenListeners.forEach((cb) => cb(next));
  }

  function create() {
    return new RealtimeConnection({
      io,
      origin: "http://localhost:7003",
      getToken: () => token,
      refresh,
      onTokenChange: (cb) => {
        tokenListeners.add(cb);
        return () => {
          unsubscribe();
          tokenListeners.delete(cb);
        };
      },
      onEvent,
    });
  }

  beforeEach(() => {
    socket = new FakeSocket();
    io = vi.fn(() => socket);
    token = "t1";
    tokenListeners = new Set();
    unsubscribe = vi.fn();
    refresh = vi.fn();
    onEvent = vi.fn();
  });

  it("start connects once to /ws with the current token in auth", () => {
    const connection = create();
    connection.start();
    connection.start();

    expect(io).toHaveBeenCalledTimes(1);
    const [origin, opts] = io.mock.calls[0] as [string, RealtimeSocketOptions];
    expect(origin).toBe("http://localhost:7003");
    expect(opts).toMatchObject({
      path: "/ws",
      transports: ["websocket"],
      withCredentials: true,
      autoConnect: false,
    });
    expect(socket.connect).toHaveBeenCalledTimes(1);

    // The auth callback reads the token at (re)connect time.
    token = "t9";
    const auth = opts.auth as (cb: (data: object) => void) => void;
    const sent = vi.fn();
    auth(sent);
    expect(sent).toHaveBeenCalledWith({ token: "t9" });
  });

  it("does not connect without a token", () => {
    token = null;
    create().start();

    expect(socket.connect).not.toHaveBeenCalled();
  });

  it("forwards server events to the handler", () => {
    create().start();

    socket.serverEmit("listing:status-changed", { listingId: "l1" });

    expect(onEvent).toHaveBeenCalledExactlyOnceWith("listing:status-changed", { listingId: "l1" });
  });

  it("reconnects when the token changes, ignores the same token", () => {
    create().start();

    changeToken("t1");
    expect(socket.disconnect).not.toHaveBeenCalled();

    changeToken("t2");
    expect(socket.disconnect).toHaveBeenCalledTimes(1);
    expect(socket.connect).toHaveBeenCalledTimes(2);
  });

  it("disconnects when the token is cleared and does not reconnect", () => {
    create().start();

    changeToken(null);

    expect(socket.disconnect).toHaveBeenCalledTimes(1);
    expect(socket.connect).toHaveBeenCalledTimes(1);
  });

  it("refreshes once on a server disconnect and reconnects with the new token", async () => {
    refresh.mockImplementation(async () => {
      changeToken("t2"); // setAuthToken fires the change channel
      return "t2";
    });
    create().start();

    socket.rejected();
    await flush();

    expect(refresh).toHaveBeenCalledExactlyOnceWith("t1");
    expect(socket.connect).toHaveBeenCalledTimes(2);
  });

  it("reconnects with a refreshed token that did not come through the change channel", async () => {
    refresh.mockResolvedValue("t3");
    create().start();

    socket.rejected();
    await flush();

    expect(socket.connect).toHaveBeenCalledTimes(2);
  });

  it("stays disconnected when the refresh fails, and refreshes a stale token only once", async () => {
    refresh.mockResolvedValue(null);
    const connection = create();
    connection.start();

    socket.rejected();
    await flush();
    socket.rejected();
    await flush();

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(socket.connect).toHaveBeenCalledTimes(1);
    connection.stop(); // clears the pending retry
  });

  it("does not refresh when the server drops an ended session (no handshake error)", async () => {
    create().start();

    socket.dropped("io server disconnect");
    await flush();

    expect(refresh).not.toHaveBeenCalled();
  });

  it("retries the handshake later when the refresh never reached the API", async () => {
    vi.useFakeTimers();
    try {
      refresh.mockResolvedValue(null); // network error: the api-client keeps the token
      create().start();

      socket.rejected();
      await vi.advanceTimersByTimeAsync(0);
      expect(refresh).toHaveBeenCalledTimes(1);
      expect(socket.connect).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(REALTIME_RETRY_MS);
      expect(socket.connect).toHaveBeenCalledTimes(2);

      socket.rejected();
      await vi.advanceTimersByTimeAsync(0);
      expect(refresh).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not retry when the failed refresh cleared the token", async () => {
    vi.useFakeTimers();
    try {
      refresh.mockImplementation(async () => {
        changeToken(null);
        return null;
      });
      create().start();

      socket.rejected("SESSION_TERMINATED");
      await vi.advanceTimersByTimeAsync(REALTIME_RETRY_MS * 2);

      expect(refresh).toHaveBeenCalledTimes(1);
      expect(socket.connect).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not refresh on a transport drop", async () => {
    create().start();

    socket.dropped("transport close");
    await flush();

    expect(refresh).not.toHaveBeenCalled();
  });

  it("stop removes the listeners, unsubscribes and disconnects", async () => {
    refresh.mockResolvedValue("t2");
    const connection = create();
    connection.start();

    connection.stop();

    expect(socket.offAny).toHaveBeenCalledTimes(1);
    expect(socket.off).toHaveBeenCalledTimes(1);
    expect(socket.disconnect).toHaveBeenCalledTimes(1);
    expect(unsubscribe).toHaveBeenCalledTimes(1);

    changeToken("t5");
    socket.serverEmit("ota:sync-state", {});
    expect(socket.connect).toHaveBeenCalledTimes(1);
    expect(onEvent).not.toHaveBeenCalled();
  });
});

describe("isRealtimeEnabled", () => {
  it("opens a socket only for an authenticated session against the real API", () => {
    expect(isRealtimeEnabled(false, "authenticated")).toBe(true);
    expect(isRealtimeEnabled(true, "authenticated")).toBe(false);
    expect(isRealtimeEnabled(false, "loading")).toBe(false);
    expect(isRealtimeEnabled(false, "unauthenticated")).toBe(false);
    expect(isRealtimeEnabled(false, "error")).toBe(false);
  });
});
