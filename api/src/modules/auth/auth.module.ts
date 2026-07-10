import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { CryptoService } from "../../common/services/crypto.service";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { JwtAccessStrategy } from "./strategies/jwt-access.strategy";
import { SessionService } from "./session.service";
import { TokenService } from "./token.service";

@Module({
  imports: [PassportModule, JwtModule.register({})],
  controllers: [AuthController],
  providers: [AuthService, TokenService, SessionService, CryptoService, JwtAccessStrategy],
  exports: [SessionService],
})
export class AuthModule {}
