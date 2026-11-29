import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { RealtimeGateway } from "./realtime.gateway";
import { RealtimeService } from "./realtime.service";
import { WsJwtGuard } from "./ws-jwt.guard";

@Module({
  // JwtModule.register({}) provides JwtService; secrets are passed per-call
  // via ConfigService (JWT_ACCESS_SECRET), matching AuthModule's pattern.
  imports: [JwtModule.register({})],
  providers: [RealtimeGateway, RealtimeService, WsJwtGuard],
  exports: [RealtimeService],
})
export class RealtimeModule {}
