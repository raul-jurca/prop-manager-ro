import { CanActivate, ExecutionContext, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { WsException } from "@nestjs/websockets";
import type { Socket } from "socket.io";
import { AccessTokenPayload } from "../auth/auth.types";
import { SessionService } from "../auth/session.service";

/** Shape stashed on socket.data after a successful handshake auth. */
export interface AuthedSocketData {
  user?: AccessTokenPayload;
}

/**
 * Authenticates a Socket.io handshake using the same access JWT as HTTP.
 * The client passes it as `auth.token` on `io.connect` (api/CLAUDE.md §8);
 * we also accept an `Authorization: Bearer <token>` handshake header as a
 * fallback. Verified against JWT_ACCESS_SECRET (§5), and — like the HTTP
 * JwtAccessStrategy — the token's session (`sid`) must still be active.
 * Rejects with `WsException("UNAUTHENTICATED" | "SESSION_TERMINATED")`.
 *
 * Reuses `SessionService.isActive` (the HTTP strategy's check). RealtimeModule
 * provides SessionService itself instead of importing AuthModule, which
 * imports RealtimeModule — importing it back would create a module cycle.
 */
@Injectable()
export class WsJwtGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const client = context.switchToWs().getClient<Socket>();
    const user = await this.authenticate(client);
    (client.data as AuthedSocketData).user = user;
    return true;
  }

  async authenticate(client: Socket): Promise<AccessTokenPayload> {
    const token = this.extractToken(client);
    if (!token) {
      throw new WsException("UNAUTHENTICATED");
    }

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, {
        secret: this.config.getOrThrow<string>("JWT_ACCESS_SECRET"),
      });
    } catch {
      throw new WsException("UNAUTHENTICATED");
    }

    if (payload.type !== "access") {
      throw new WsException("UNAUTHENTICATED");
    }

    if (!(await this.isSessionActive(payload.sid))) {
      throw new WsException("SESSION_TERMINATED");
    }

    return payload;
  }

  /** Same rule as the HTTP JwtAccessStrategy: `isActive` and `terminatedAt IS NULL`. */
  async isSessionActive(sessionId: string): Promise<boolean> {
    return (await this.sessions.isActive(sessionId)) !== null;
  }

  private extractToken(client: Socket): string | undefined {
    const authToken = client.handshake?.auth?.token as string | undefined;
    if (authToken) {
      return authToken.replace(/^Bearer\s+/i, "");
    }
    const header = client.handshake?.headers?.authorization;
    if (typeof header === "string" && header.length > 0) {
      return header.replace(/^Bearer\s+/i, "");
    }
    return undefined;
  }
}
