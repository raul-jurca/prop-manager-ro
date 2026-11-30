import { InjectQueue } from "@nestjs/bullmq";
import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { OtaPlatform, OtaSync, OtaSyncState } from "@prisma/client";
import { Queue } from "bullmq";
import { OtaAdapterRegistry } from "./adapters/ota-adapter.registry";
import { ConnectOtaDto } from "./dto/connect-ota.dto";
import { OTA_ENQUEUE_TIMEOUT_MS, OTA_SYNC_JOB, OTA_SYNC_QUEUE } from "./ota.constants";
import { OtaRepository } from "./ota.repository";
import { OtaAdapterInfo, OtaChannelGroup, OtaSyncJobData } from "./ota.types";

@Injectable()
export class OtaService {
  private readonly logger = new Logger(OtaService.name);

  constructor(
    private readonly repo: OtaRepository,
    @InjectQueue(OTA_SYNC_QUEUE) private readonly queue: Queue<OtaSyncJobData>,
    private readonly adapters: OtaAdapterRegistry,
  ) {}

  /** GET /api/ota/adapter — which adapters run (the UI shows a "Sandbox" badge). */
  getAdapterInfo(): OtaAdapterInfo {
    const adapters = this.adapters.list();
    return {
      mode: this.adapters.mode(),
      webhooksEnabled: adapters.length > 0 && adapters.every((a) => a.webhooksEnabled),
      platforms: adapters.map((a) => a.platform),
    };
  }

  async getChannels(): Promise<OtaChannelGroup[]> {
    const rows = await this.repo.listForOrg();
    const groups = new Map<string, OtaChannelGroup>();
    for (const row of rows) {
      const { listing, ...channel } = row;
      const group =
        groups.get(row.listing_id) ??
        ({
          listingId: row.listing_id,
          title: listing.title,
          channels: [],
        } satisfies OtaChannelGroup);
      group.channels.push(channel);
      groups.set(row.listing_id, group);
    }
    return [...groups.values()];
  }

  async connect(organizationId: string, listingId: string, dto: ConnectOtaDto): Promise<OtaSync> {
    const listing = await this.repo.findListing(listingId);
    if (!listing) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "Listing not found." });
    }
    // SECURITY (api/CLAUDE.md §12): dto.credentials are validated then discarded here —
    // never written to Postgres and never placed in the Redis job payload.
    const channel = await this.repo.upsertPending(listingId, dto.platform, organizationId);
    await this.enqueue(channel, organizationId, "connect");
    return channel;
  }

  async resync(organizationId: string, listingId: string, platform: OtaPlatform): Promise<OtaSync> {
    const existing = await this.repo.findChannel(listingId, platform);
    if (!existing) {
      throw channelNotConnected();
    }
    const channel = await this.repo.upsertPending(listingId, platform, organizationId);
    await this.enqueue(channel, organizationId, "resync");
    return channel;
  }

  /**
   * Takes the listing off the channel (best effort: a failure is logged and never blocks the
   * disconnect), then deletes the row. Nothing to unpublish before the first successful push; a
   * push still in flight unpublishes its own result when it finds the row gone (processor).
   */
  async disconnect(listingId: string, platform: OtaPlatform): Promise<void> {
    const channel = await this.repo.findChannel(listingId, platform);
    if (!channel) {
      throw channelNotConnected();
    }
    if (channel.externalId) {
      try {
        await this.adapters.get(platform).unpublishListing({
          externalId: channel.externalId,
          organizationId: channel.organization_id,
        });
      } catch (err: unknown) {
        const reason = err instanceof Error ? err.message : String(err);
        this.logger.warn(`Unpublish of ${platform} listing ${listingId} failed: ${reason}`);
      }
    }
    const count = await this.repo.deleteChannel(listingId, platform);
    if (count === 0) {
      throw channelNotConnected();
    }
  }

  /**
   * Called by the listing state machine on → LIVE. Queues a push per platform.
   * Every channel row is written first, so a queue failure never leaves a platform without a row;
   * a channel whose job could not be queued (in OTA_ENQUEUE_TIMEOUT_MS) is marked FAILED, so it
   * shows up as resyncable on /manager/ota, and the call then rejects.
   */
  async enqueuePublish(input: {
    organizationId: string;
    listingId: string;
    platforms: readonly OtaPlatform[];
  }): Promise<void> {
    const { organizationId, listingId } = input;
    const channels: OtaSync[] = [];
    for (const platform of input.platforms) {
      channels.push(await this.repo.upsertPending(listingId, platform, organizationId));
    }

    const results = await Promise.allSettled(
      channels.map((channel) =>
        withTimeout(this.enqueue(channel, organizationId, "publish"), OTA_ENQUEUE_TIMEOUT_MS),
      ),
    );
    const failures: string[] = [];
    for (const [i, result] of results.entries()) {
      if (result.status === "fulfilled") continue;
      const reason = result.reason instanceof Error ? result.reason.message : String(result.reason);
      await this.repo.setState(channels[i].id, organizationId, OtaSyncState.FAILED, {
        lastError: `Could not queue the OTA push: ${reason}`,
      });
      failures.push(`${channels[i].platform}: ${reason}`);
    }
    if (failures.length > 0) {
      throw new Error(`OTA publish enqueue failed (${failures.join("; ")})`);
    }
  }

  private async enqueue(
    channel: OtaSync,
    organizationId: string,
    trigger: OtaSyncJobData["trigger"],
  ): Promise<void> {
    const data: OtaSyncJobData = {
      otaSyncId: channel.id,
      organizationId,
      listingId: channel.listing_id,
      platform: channel.platform,
      trigger,
    };
    await this.queue.add(OTA_SYNC_JOB, data, {
      // One job per channel at a time: two concurrent pushes could both see externalId null and
      // create the listing twice. A request made while one runs is queued once, after it ends.
      deduplication: { id: channel.id, keepLastIfActive: true },
      attempts: 3,
      backoff: { type: "exponential", delay: 2000 },
      removeOnComplete: true,
      removeOnFail: 100,
    });
  }
}

function channelNotConnected(): NotFoundException {
  return new NotFoundException({ code: "NOT_FOUND", message: "Channel not connected." });
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}
