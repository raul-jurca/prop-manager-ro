import { InjectQueue } from "@nestjs/bullmq";
import { Injectable, NotFoundException } from "@nestjs/common";
import { OtaPlatform, OtaSync } from "@prisma/client";
import { Queue } from "bullmq";
import { ConnectOtaDto } from "./dto/connect-ota.dto";
import { OTA_SYNC_JOB, OTA_SYNC_QUEUE } from "./ota.constants";
import { OtaRepository } from "./ota.repository";
import { OtaChannelGroup, OtaSyncJobData } from "./ota.types";

@Injectable()
export class OtaService {
  constructor(
    private readonly repo: OtaRepository,
    @InjectQueue(OTA_SYNC_QUEUE) private readonly queue: Queue<OtaSyncJobData>,
  ) {}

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
    const channel = await this.repo.upsertPending(listingId, dto.platform);
    await this.enqueue(channel, organizationId, "connect");
    return channel;
  }

  async resync(organizationId: string, listingId: string, platform: OtaPlatform): Promise<OtaSync> {
    const existing = await this.repo.findChannel(listingId, platform);
    if (!existing) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "Channel not connected." });
    }
    const channel = await this.repo.upsertPending(listingId, platform);
    await this.enqueue(channel, organizationId, "resync");
    return channel;
  }

  async disconnect(listingId: string, platform: OtaPlatform): Promise<void> {
    const count = await this.repo.deleteChannel(listingId, platform);
    if (count === 0) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "Channel not connected." });
    }
  }

  /** Called by the listing state machine on APPROVED → LIVE. Queues a push per platform. */
  async enqueuePublish(input: {
    organizationId: string;
    listingId: string;
    platforms: OtaPlatform[];
  }): Promise<void> {
    for (const platform of input.platforms) {
      const channel = await this.repo.upsertPending(input.listingId, platform);
      await this.enqueue(channel, input.organizationId, "publish");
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
      attempts: 3,
      backoff: { type: "exponential", delay: 2000 },
      removeOnComplete: true,
      removeOnFail: 100,
    });
  }
}
