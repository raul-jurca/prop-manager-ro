import { Inject, Injectable } from "@nestjs/common";
import { OtaPlatform } from "@prisma/client";
import { OtaAdapterError, OtaAdapterMode, OtaChannelAdapter } from "./ota-channel-adapter";

/** DI token: the `OtaChannelAdapter[]` built by `otaAdaptersProvider` (one per platform). */
export const OTA_ADAPTERS = Symbol("OTA_ADAPTERS");

/** Overall mode: every adapter's mode, or "mixed" when sandbox and live adapters coexist. */
export type OtaRegistryMode = OtaAdapterMode | "mixed";

@Injectable()
export class OtaAdapterRegistry {
  private readonly byPlatform = new Map<OtaPlatform, OtaChannelAdapter>();

  constructor(@Inject(OTA_ADAPTERS) adapters: readonly OtaChannelAdapter[]) {
    for (const adapter of adapters) {
      this.byPlatform.set(adapter.platform, adapter);
    }
  }

  /** The adapter for `platform`, or undefined when none is registered. */
  find(platform: OtaPlatform): OtaChannelAdapter | undefined {
    return this.byPlatform.get(platform);
  }

  /** The adapter for `platform`; a non-retryable OtaAdapterError when none is registered. */
  get(platform: OtaPlatform): OtaChannelAdapter {
    const adapter = this.find(platform);
    if (!adapter) {
      throw new OtaAdapterError(`No adapter for ${platform}`, { retryable: false });
    }
    return adapter;
  }

  list(): OtaChannelAdapter[] {
    return [...this.byPlatform.values()];
  }

  mode(): OtaRegistryMode {
    const modes = new Set(this.list().map((a) => a.mode));
    if (modes.size === 1) return [...modes][0];
    // An empty registry pushes nothing anywhere: report it like the sandbox.
    return modes.size === 0 ? "sandbox" : "mixed";
  }
}
