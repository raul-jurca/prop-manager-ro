import { Injectable } from "@nestjs/common";

export const OTA_PUBLISH_QUEUE = Symbol("OTA_PUBLISH_QUEUE");

export interface OtaPublishQueueInput {
  listingId: string;
  organizationId: string;
}

export interface OtaPublishQueue {
  enqueuePublish(input: OtaPublishQueueInput): Promise<void>;
}

/**
 * Default no-op provider registered under OTA_PUBLISH_QUEUE until the OTA module
 * (plan 13, `src/modules/ota/queue/ota-sync.processor.ts`) registers its real
 * BullMQ-backed provider under the same token. See ApprovalsModule.
 */
@Injectable()
export class NoopOtaPublishQueue implements OtaPublishQueue {
  async enqueuePublish(_input: OtaPublishQueueInput): Promise<void> {
    // Intentionally empty — real enqueue lands with the OTA module (plan 13).
    return Promise.resolve();
  }
}
