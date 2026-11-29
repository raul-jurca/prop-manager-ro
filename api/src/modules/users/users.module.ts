import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { CryptoService } from "../../common/services/crypto.service";
import { MailModule } from "../../mail/mail.module";
import { AuthModule } from "../auth/auth.module";
import { RealtimeModule } from "../realtime/realtime.module";
import { UsersController } from "./users.controller";
import { UsersRepository } from "./users.repository";
import { UsersService } from "./users.service";

@Module({
  imports: [ConfigModule, MailModule, RealtimeModule, AuthModule],
  controllers: [UsersController],
  providers: [UsersService, UsersRepository, CryptoService],
  exports: [UsersRepository],
})
export class UsersModule {}
