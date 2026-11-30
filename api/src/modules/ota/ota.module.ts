import { BullModule, BullRootModuleOptions } from "@nestjs/bullmq";
import { Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { BookingsModule } from "../bookings/bookings.module";
import { RealtimeModule } from "../realtime/realtime.module";
import { RealtimeService } from "../realtime/realtime.service";
import { OtaAdapterRegistry } from "./adapters/ota-adapter.registry";
import { otaAdaptersProvider } from "./adapters/ota-adapters.provider";
import { OtaController } from "./ota.controller";
import { BullOtaPublishQueue, OTA_PUBLISH_QUEUE } from "./ota-publish-queue";
import { OTA_SYNC_QUEUE } from "./ota.constants";
import { OtaRepository } from "./ota.repository";
import { OtaService } from "./ota.service";
import { OtaSyncProcessor } from "./ota-sync.processor";
import { OtaWebhooksController } from "./ota-webhooks.controller";
import { OtaWebhooksRepository } from "./ota-webhooks.repository";
import { OtaWebhooksService } from "./ota-webhooks.service";
import { OTA_REALTIME } from "./ota.types";

/**
 * BullMQ root connection, parsed from REDIS_URL so a single URL configures host/port/auth/TLS.
 * Exported for e2e specs that isolate their queues with a `prefix`.
 */
export function bullRootOptions(config: ConfigService): BullRootModuleOptions {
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
}

@Module({
  imports: [
    BullModule.forRootAsync({ inject: [ConfigService], useFactory: bullRootOptions }),
    BullModule.registerQueue({ name: OTA_SYNC_QUEUE }),
    // Plan 10 (Realtime) has landed and exports RealtimeService, so the OTA module consumes the
    // real emitter (via OTA_REALTIME below) rather than the plan's interim no-op default.
    RealtimeModule,
    // Webhook booking import (BookingsService). BookingsModule does not import OtaModule: no cycle.
    BookingsModule,
  ],
  controllers: [OtaController, OtaWebhooksController],
  providers: [
    OtaService,
    OtaRepository,
    OtaSyncProcessor,
    OtaWebhooksService,
    OtaWebhooksRepository,
    // Channel adapters (sandbox today; OTA_ADAPTER selects the set) + the per-platform lookup.
    // buildOtaAdapters logs a warning when production runs on the sandbox.
    otaAdaptersProvider,
    OtaAdapterRegistry,
    { provide: OTA_REALTIME, useExisting: RealtimeService },
    // Consumed by ListingStateMachineService: any transition to LIVE queues the OTA push.
    { provide: OTA_PUBLISH_QUEUE, useClass: BullOtaPublishQueue },
  ],
  exports: [OtaService, OTA_PUBLISH_QUEUE],
})
export class OtaModule {}
