import { Processor, WorkerHost } from "@nestjs/bullmq";
import { Inject, Logger } from "@nestjs/common";
import { OtaSync, OtaSyncState } from "@prisma/client";
import { Job } from "bullmq";
import { OtaAdapterRegistry } from "./adapters/ota-adapter.registry";
import { OtaAdapterError } from "./adapters/ota-channel-adapter";
import { OTA_SYNC_QUEUE } from "./ota.constants";
import { OtaRepository } from "./ota.repository";
import { OTA_REALTIME, OtaRealtimeEmitter, OtaSyncJobData } from "./ota.types";

/** `OtaSync.lastError` is cut to this many characters. */
export const OTA_LAST_ERROR_MAX = 500;

/**
 * Pushes a listing to one channel through its adapter (api/CLAUDE.md §3 OTA):
 * SYNCING → snapshot → adapter.pushListing → SYNCED { externalId }, emitting `ota:sync-state` at
 * each write. A failure sets FAILED { lastError } and rethrows: a retryable one lets BullMQ retry,
 * a non-retryable one (`OtaAdapterError { retryable: false }`) discards the job first.
 */
@Processor(OTA_SYNC_QUEUE)
export class OtaSyncProcessor extends WorkerHost {
  private readonly logger = new Logger(OtaSyncProcessor.name);

  constructor(
    private readonly repo: OtaRepository,
    private readonly adapters: OtaAdapterRegistry,
    @Inject(OTA_REALTIME) private readonly realtime: OtaRealtimeEmitter,
  ) {
    super();
  }

  async process(job: Job<OtaSyncJobData>): Promise<void> {
    const { otaSyncId, organizationId, listingId, platform, trigger } = job.data;

    // The SYNCING write returns the row: null = disconnected meanwhile, nothing left to update.
    const channel = await this.writeState(otaSyncId, organizationId, OtaSyncState.SYNCING);
    if (!channel) return;

    try {
      const listing = await this.repo.findListingSnapshot(listingId, organizationId);
      if (!listing) {
        throw new OtaAdapterError("Listing not found", { retryable: false });
      }
      const adapter = this.adapters.get(platform);
      const { externalId } = await adapter.pushListing({
        otaSyncId,
        trigger,
        externalId: channel.externalId,
        listing,
      });
      const synced = await this.writeState(otaSyncId, organizationId, OtaSyncState.SYNCED, {
        lastSyncAt: new Date(),
        lastError: null,
        externalId,
      });
      if (!synced) {
        // Disconnected while the push was in flight: disconnect saw no externalId, so take the
        // listing we just pushed back off the channel (best effort).
        await adapter
          .unpublishListing({ externalId, organizationId })
          .catch((e: unknown) =>
            this.logger.warn(`Unpublish after disconnect failed: ${errorMessage(e)}`),
          );
      }
    } catch (err: unknown) {
      if (err instanceof OtaAdapterError && !err.retryable) {
        job.discard(); // retrying cannot fix a validation / configuration failure
      }
      try {
        await this.writeState(otaSyncId, organizationId, OtaSyncState.FAILED, {
          lastError: errorMessage(err).slice(0, OTA_LAST_ERROR_MAX),
        });
      } catch (writeErr: unknown) {
        this.logger.error(`Could not mark ${otaSyncId} FAILED: ${errorMessage(writeErr)}`);
      }
      throw err; // surface the original error to BullMQ so the job is recorded as failed / retried
    }
  }

  private async writeState(
    otaSyncId: string,
    organizationId: string,
    state: OtaSyncState,
    extra?: Parameters<OtaRepository["setState"]>[3],
  ): Promise<OtaSync | null> {
    const row = await this.repo.setState(otaSyncId, organizationId, state, extra);
    if (row) this.realtime.emitOtaSyncState(organizationId, row);
    return row;
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : "OTA sync failed";
}
