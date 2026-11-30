import { OtaPlatform, OtaSync } from "@prisma/client";
import type { OtaRegistryMode } from "./adapters/ota-adapter.registry";

/** Payload placed on the ota-sync queue. Contains NO credentials (api/CLAUDE.md §12). */
export interface OtaSyncJobData {
  otaSyncId: string;
  organizationId: string;
  listingId: string;
  platform: OtaPlatform;
  trigger: "connect" | "resync" | "publish";
}

/** GET /api/ota/channels — OtaSync rows grouped by their listing. */
export interface OtaChannelGroup {
  listingId: string;
  title: string;
  channels: OtaSync[];
}

/** GET /api/ota/adapter. */
export interface OtaAdapterInfo {
  mode: OtaRegistryMode;
  webhooksEnabled: boolean;
  platforms: OtaPlatform[];
}

/**
 * Minimal realtime surface the OTA module consumes. Decouples this module from the
 * Realtime module (plan 10). Matches RealtimeService.emitOtaSyncState(orgId, otaSync).
 */
export interface OtaRealtimeEmitter {
  emitOtaSyncState(organizationId: string, otaSync: unknown): void;
}

/** DI token for OtaRealtimeEmitter. OtaModule provides a no-op default until plan 10 lands. */
export const OTA_REALTIME = Symbol("OTA_REALTIME");
