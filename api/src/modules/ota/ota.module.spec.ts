import { getQueueToken } from "@nestjs/bullmq";
import { ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { OTA_SYNC_QUEUE } from "./ota.constants";
import { OtaRepository } from "./ota.repository";
import { OtaService } from "./ota.service";
import { BullOtaPublishQueue, OTA_PUBLISH_QUEUE } from "./ota-publish-queue";
import { OtaModule } from "./ota.module";
import { OtaAdapterRegistry, OTA_ADAPTERS } from "./adapters/ota-adapter.registry";
import { otaAdaptersProvider } from "./adapters/ota-adapters.provider";

describe("OtaModule wiring", () => {
  it("exports OTA_PUBLISH_QUEUE next to OtaService", () => {
    const exported = Reflect.getMetadata("exports", OtaModule) as unknown[];
    expect(exported).toEqual(expect.arrayContaining([OtaService, OTA_PUBLISH_QUEUE]));
  });

  it("resolves OTA_PUBLISH_QUEUE to a BullOtaPublishQueue backed by OtaService", async () => {
    const providers = Reflect.getMetadata("providers", OtaModule) as unknown[];
    const queueProvider = providers.find(
      (p): p is { provide: symbol; useClass: unknown } =>
        typeof p === "object" && p !== null && "provide" in p && p.provide === OTA_PUBLISH_QUEUE,
    );
    expect(queueProvider?.useClass).toBe(BullOtaPublishQueue);

    const moduleRef = await Test.createTestingModule({
      providers: [
        OtaService,
        { provide: OtaRepository, useValue: {} },
        { provide: getQueueToken(OTA_SYNC_QUEUE), useValue: {} },
        { provide: OTA_PUBLISH_QUEUE, useClass: BullOtaPublishQueue },
        { provide: OtaAdapterRegistry, useValue: {} },
      ],
    }).compile();

    expect(moduleRef.get(OTA_PUBLISH_QUEUE)).toBeInstanceOf(BullOtaPublishQueue);
  });

  it("provides the adapters + registry, and the registry resolves every platform", async () => {
    const providers = Reflect.getMetadata("providers", OtaModule) as unknown[];
    expect(providers).toEqual(expect.arrayContaining([otaAdaptersProvider, OtaAdapterRegistry]));

    const moduleRef = await Test.createTestingModule({
      providers: [
        { provide: ConfigService, useValue: { get: () => undefined } },
        otaAdaptersProvider,
        OtaAdapterRegistry,
      ],
    }).compile();

    const registry = moduleRef.get(OtaAdapterRegistry);
    expect(moduleRef.get(OTA_ADAPTERS)).toHaveLength(4);
    expect(registry.mode()).toBe("sandbox");
    for (const platform of ["Booking", "Airbnb", "VRBO", "Expedia"] as const) {
      expect(registry.get(platform).platform).toBe(platform);
    }
  });
});
