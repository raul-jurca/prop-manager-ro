import type { INestApplication } from "@nestjs/common";
import type { AddressInfo } from "net";
import { io, type Socket } from "socket.io-client";
import { RealtimeGateway } from "../src/modules/realtime/realtime.gateway";
import { sessionRoom } from "../src/modules/realtime/realtime.service";

/** Shared Socket.io helpers for the e2e specs that talk to the /ws gateway. */

const DEFAULT_TIMEOUT_MS = 5_000;

/** Port of an app started with `app.listen(0)`. */
export function listeningPort(app: INestApplication): number {
  return (app.getHttpServer().address() as AddressInfo).port;
}

/** The `sid` claim of an access token (no verification — the server already signed it). */
export function sessionIdOf(token: string): string {
  const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()) as {
    sid: string;
  };
  return payload.sid;
}

export function openSocket(port: number, token?: string): Socket {
  return io(`http://127.0.0.1:${port}`, {
    path: "/ws",
    transports: ["websocket"],
    auth: token ? { token } : {},
    reconnection: false,
    forceNew: true,
  });
}

/** Resolves with the payload of the next `event` on `socket`, rejects after `timeoutMs`. */
export function nextEvent<T>(
  socket: Socket,
  event: string,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const handler = (payload: T): void => {
      clearTimeout(timer);
      resolve(payload);
    };
    const timer = setTimeout(() => {
      socket.off(event, handler);
      reject(new Error(`timed out waiting for "${event}"`));
    }, timeoutMs);
    socket.once(event, handler);
  });
}

/** Records every payload of `event` on `socket` from now on. */
export function collect<T>(socket: Socket, event: string): T[] {
  const received: T[] = [];
  socket.on(event, (payload: T) => received.push(payload));
  return received;
}

/** Polls `predicate` until it holds, rejecting after `timeoutMs`. */
export async function waitUntil(
  predicate: () => boolean | Promise<boolean>,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!(await predicate())) {
    if (Date.now() > deadline) {
      throw new Error("timed out waiting for condition");
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

/**
 * Opens a socket with `token` and waits until the gateway has authenticated it and joined
 * its rooms (all rooms are joined in one call, so the session room stands for all of them).
 */
export async function connectAuthed(app: INestApplication, token: string): Promise<Socket> {
  const socket = openSocket(listeningPort(app), token);
  await nextEvent(socket, "connect");
  const { server } = app.get(RealtimeGateway);
  const room = sessionRoom(sessionIdOf(token));
  await waitUntil(async () =>
    (await server.in(room).fetchSockets()).some((remote) => remote.id === socket.id),
  );
  return socket;
}

/** Waits for the server to reject the handshake; returns the `error` message it sent. */
export async function expectRejected(socket: Socket): Promise<string> {
  const [error, reason] = await Promise.all([
    nextEvent<{ message: string }>(socket, "error"),
    nextEvent<string>(socket, "disconnect"),
  ]);
  if (reason !== "io server disconnect") {
    throw new Error(`expected a server disconnect, got "${reason}"`);
  }
  return error.message;
}
