import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { SessionService } from "../auth/session.service";
import { RealtimeGateway } from "./realtime.gateway";
import { RealtimeService } from "./realtime.service";
import { WsJwtGuard } from "./ws-jwt.guard";

@Module({
  // JwtModule.register({}) provides JwtService; secrets are passed per-call
  // via ConfigService (JWT_ACCESS_SECRET), matching AuthModule's pattern.
  // SessionService (stateless, global PrismaService) backs the handshake's
  // active-session check; importing AuthModule instead would be a cycle.
  imports: [JwtModule.register({})],
  providers: [RealtimeGateway, RealtimeService, WsJwtGuard, SessionService],
  exports: [RealtimeService],
})
export class RealtimeModule {}
