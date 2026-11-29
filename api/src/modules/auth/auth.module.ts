import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { CryptoService } from "../../common/services/crypto.service";
import { PasswordPolicyService } from "../../common/services/password-policy.service";
import { MailModule } from "../../mail/mail.module";
import { RealtimeModule } from "../realtime/realtime.module";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { JwtAccessStrategy } from "./strategies/jwt-access.strategy";
import { SessionService } from "./session.service";
import { TokenService } from "./token.service";

@Module({
  imports: [PassportModule, JwtModule.register({}), MailModule, RealtimeModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    TokenService,
    SessionService,
    CryptoService,
    PasswordPolicyService,
    JwtAccessStrategy,
  ],
  exports: [SessionService, PasswordPolicyService, TokenService],
})
export class AuthModule {}
