import { Injectable } from "@nestjs/common";
import { OtaPlatform } from "@prisma/client";
import { OtaService } from "./ota.service";

/** DI token for the OTA push queue the listing state machine calls on → LIVE. */
export const OTA_PUBLISH_QUEUE = Symbol("OTA_PUBLISH_QUEUE");

export interface OtaPublishQueueInput {
  listingId: string;
  organizationId: string;
  platforms: readonly OtaPlatform[];
}

export interface OtaPublishQueue {
  enqueuePublish(input: OtaPublishQueueInput): Promise<void>;
}

/** BullMQ-backed implementation: one `ota-sync` job (trigger "publish") per platform. */
@Injectable()
export class BullOtaPublishQueue implements OtaPublishQueue {
  constructor(private readonly ota: OtaService) {}

  async enqueuePublish(input: OtaPublishQueueInput): Promise<void> {
    if (input.platforms.length === 0) return;
    await this.ota.enqueuePublish(input);
  }
}
