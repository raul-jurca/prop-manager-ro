import { FactoryProvider, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { OtaPlatform } from "@prisma/client";
import { OtaChannelAdapter } from "./ota-channel-adapter";
import { OTA_ADAPTERS } from "./ota-adapter.registry";
import { isOtaPlatform, splitPlatformList } from "./ota-platform-list";
import { SandboxOtaAdapter } from "./sandbox-ota.adapter";

/**
 * Builds one adapter per platform from env. `OTA_ADAPTER` only accepts "sandbox" today
 * (env.validation.ts); a real connector adds its branch here for `OTA_ADAPTER=live` and reads its
 * own `OTA_<PLATFORM>_*` env (api/CLAUDE.md §3 OTA "Plugging in a real connector").
 */
export function buildOtaAdapters(config: ConfigService): OtaChannelAdapter[] {
  // Values were validated (and the latency converted to a number) by env.validation.ts.
  const options = {
    failPlatforms: splitPlatformList(config.get<string>("OTA_SANDBOX_FAIL_PLATFORMS")).filter(
      isOtaPlatform,
    ),
    latencyMs: Number(config.get<number | string>("OTA_SANDBOX_LATENCY_MS") ?? 0) || 0,
    webhookSecret: config.get<string>("OTA_SANDBOX_WEBHOOK_SECRET") || null,
  };
  if (config.get<string>("NODE_ENV") === "production") {
    new Logger("OtaModule").warn(
      "OTA adapters run in SANDBOX mode — nothing is sent to the channels",
    );
  }
  return Object.values(OtaPlatform).map((platform) => new SandboxOtaAdapter(platform, options));
}

export const otaAdaptersProvider: FactoryProvider<OtaChannelAdapter[]> = {
  provide: OTA_ADAPTERS,
  inject: [ConfigService],
  useFactory: buildOtaAdapters,
};
