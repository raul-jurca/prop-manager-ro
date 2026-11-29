import { BullModule } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { RealtimeModule } from "../realtime/realtime.module";
import { RealtimeService } from "../realtime/realtime.service";
import { OtaController } from "./ota.controller";
import { OTA_SYNC_QUEUE } from "./ota.constants";
import { OtaRepository } from "./ota.repository";
import { OtaService } from "./ota.service";
import { OtaSyncProcessor } from "./ota-sync.processor";
import { OTA_REALTIME } from "./ota.types";

@Module({
  imports: [
    // BullMQ root connection. Parsed from REDIS_URL so a single URL configures host/port/auth/TLS.
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const url = new URL(config.getOrThrow<string>("REDIS_URL"));
        return {
          connection: {
            host: url.hostname,
            port: url.port ? Number(url.port) : 6379,
            username: url.username || undefined,
            password: url.password || undefined,
            ...(url.protocol === "rediss:" ? { tls: {} } : {}),
            // Required by BullMQ for blocking worker connections.
            maxRetriesPerRequest: null,
          },
        };
      },
    }),
    BullModule.registerQueue({ name: OTA_SYNC_QUEUE }),
    // Plan 10 (Realtime) has landed and exports RealtimeService, so the OTA module consumes the
    // real emitter (via OTA_REALTIME below) rather than the plan's interim no-op default.
    RealtimeModule,
  ],
  controllers: [OtaController],
  providers: [
    OtaService,
    OtaRepository,
    OtaSyncProcessor,
    { provide: OTA_REALTIME, useExisting: RealtimeService },
  ],
  exports: [OtaService],
})
export class OtaModule {}
