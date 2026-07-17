import { Logger } from "@nestjs/common";
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import type { Server, Socket } from "socket.io";
import { RealtimeService } from "./realtime.service";
import { AuthedSocketData, WsJwtGuard } from "./ws-jwt.guard";

/**
 * Socket.io gateway mounted at /ws (api/CLAUDE.md §8). Authenticates every
 * handshake with the access JWT and joins the socket to its personal room
 * (`user:{sub}`) and, when present, its org room (`org:{organization_id}`).
 * No client→server message handlers exist in Phase 2, so the global HTTP
 * JwtAccessGuard never runs here — auth happens in handleConnection.
 *
 * NOTE: the decorator's cors.origin reflects the request origin; production
 * origin locking is handled by the HTTP CORS allowlist and a reverse proxy.
 * The HTTP global prefix (/api) does not apply to WebSocket paths.
 */
@WebSocketGateway({ path: "/ws", cors: { origin: true, credentials: true } })
export class RealtimeGateway
  implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect
{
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
    } catch {
      client.emit("error", { message: "UNAUTHENTICATED" });
      client.disconnect(true);
      return;
    }

    (client.data as AuthedSocketData).user = user;
    await client.join(`user:${user.sub}`);
    if (user.organization_id) {
      await client.join(`org:${user.organization_id}`);
    }
    this.logger.debug(`socket ${client.id} joined user:${user.sub}`);
  }

  handleDisconnect(client: Socket): void {
    this.logger.debug(`socket ${client.id} disconnected`);
  }
}
