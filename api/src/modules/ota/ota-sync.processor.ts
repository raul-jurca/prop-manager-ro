import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Inject } from "@nestjs/common";
import { OtaSyncState } from "@prisma/client";
import { Job } from "bullmq";
import { OTA_SYNC_QUEUE } from "./ota.constants";
import { OtaRepository } from "./ota.repository";
import { OTA_REALTIME, OtaRealtimeEmitter, OtaSyncJobData } from "./ota.types";

@Processor(OTA_SYNC_QUEUE)
export class OtaSyncProcessor extends WorkerHost {
  constructor(
    private readonly repo: OtaRepository,
    @Inject(OTA_REALTIME) private readonly realtime: OtaRealtimeEmitter,
  ) {
    super();
  }

  async process(job: Job<OtaSyncJobData>): Promise<void> {
    const { otaSyncId, organizationId } = job.data;

    const syncing = await this.repo.setState(otaSyncId, organizationId, OtaSyncState.SYNCING);
    if (syncing) {
      this.realtime.emitOtaSyncState(organizationId, syncing);
    }

    try {
      // Phase 2: no live channel-manager integration yet. Simulate a successful push.
      // When a real provider lands, exchange credentials for a token here and persist it as externalId.
      const synced = await this.repo.setState(otaSyncId, organizationId, OtaSyncState.SYNCED, {
        lastSyncAt: new Date(),
        lastError: null,
      });
      if (synced) {
        this.realtime.emitOtaSyncState(organizationId, synced);
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "OTA sync failed";
      const failed = await this.repo.setState(otaSyncId, organizationId, OtaSyncState.FAILED, {
        lastError: message,
      });
      if (failed) {
        this.realtime.emitOtaSyncState(organizationId, failed);
      }
      throw err; // surface to BullMQ so the job is recorded as failed / retried
    }
  }
}
