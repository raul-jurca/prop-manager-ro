import { Logger } from "@nestjs/common";
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
  WsException,
} from "@nestjs/websockets";
import type { Server, Socket } from "socket.io";
import { RealtimeService, SYSTEM_ROOM, sessionRoom } from "./realtime.service";
import { AuthedSocketData, WsJwtGuard } from "./ws-jwt.guard";

/**
 * Socket.io gateway mounted at /ws (api/CLAUDE.md §8). Authenticates every
 * handshake with the access JWT (whose session must still be active) and joins
 * the socket to its personal room (`user:{sub}`), its session room
 * (`session:{sid}`, used to drop the sockets of a terminated session), its org
 * room (`org:{organization_id}`) when present, and — for SYSTEM_ADMINISTRATOR —
 * the `system` room. A rejected handshake gets `error { message }`
 * (`UNAUTHENTICATED` | `SESSION_TERMINATED`) and is disconnected.
 * No client→server message handlers exist in Phase 2, so the global HTTP
 * JwtAccessGuard never runs here — auth happens in handleConnection.
 *
 * NOTE: the decorator's cors.origin reflects the request origin; production
 * origin locking is handled by the HTTP CORS allowlist and a reverse proxy.
 * The HTTP global prefix (/api) does not apply to WebSocket paths.
 */
@WebSocketGateway({ path: "/ws", cors: { origin: true, credentials: true } })
export class RealtimeGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  private readonly logger = new Logger(RealtimeGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private readonly wsJwtGuard: WsJwtGuard,
    private readonly realtime: RealtimeService,
  ) {}

  afterInit(server: Server): void {
    // Hand the live Socket.io server to the service so its emit helpers work.
    this.realtime.setServer(server);
    this.logger.log("Realtime gateway initialised on /ws");
  }

  async handleConnection(client: Socket): Promise<void> {
    let user;
    try {
      user = await this.wsJwtGuard.authenticate(client);
    } catch (error) {
      const terminated = error instanceof WsException && error.getError() === "SESSION_TERMINATED";
      this.reject(client, terminated ? "SESSION_TERMINATED" : "UNAUTHENTICATED");
      return;
    }

    (client.data as AuthedSocketData).user = user;
    const rooms = [`user:${user.sub}`, sessionRoom(user.sid)];
    if (user.organization_id) {
      rooms.push(`org:${user.organization_id}`);
    }
    if (user.role === "SYSTEM_ADMINISTRATOR") {
      rooms.push(SYSTEM_ROOM);
    }
    await client.join(rooms);
    // A session ended between the guard's check and this join was announced (and its
    // sockets dropped) while this socket was not in `session:{sid}` yet — re-check now.
    if (!(await this.wsJwtGuard.isSessionActive(user.sid))) {
      this.reject(client, "SESSION_TERMINATED");
      return;
    }
    this.logger.debug(`socket ${client.id} joined user:${user.sub}`);
  }

  private reject(client: Socket, message: "UNAUTHENTICATED" | "SESSION_TERMINATED"): void {
    client.emit("error", { message });
    client.disconnect(true);
  }

  handleDisconnect(client: Socket): void {
    this.logger.debug(`socket ${client.id} disconnected`);
  }
}
