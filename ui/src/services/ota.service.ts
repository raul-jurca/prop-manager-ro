import { USE_MOCKS } from "@/lib/use-mocks";
import { apiClient, ApiError } from "@/lib/api-client";
import { delay } from "@/lib/delay";
import { buildMockOtaChannel, buildMockOtaGroups, mockListingTitle } from "@/data/mock-ota";
import { OTA_PLATFORMS } from "@/lib/ota-rows";
import type {
  OtaAdapterInfo,
  OtaChannel,
  OtaChannelGroup,
  OtaCredentials,
  OtaPlatform,
} from "@/types/ota.types";

// In-memory mock store (demo mode only).
let mockGroups: OtaChannelGroup[] = buildMockOtaGroups();

/** Resets the mock store to its seed (tests). */
export function resetMockOta(): void {
  mockGroups = buildMockOtaGroups();
}

function upsertMockChannel(listingId: string, platform: OtaPlatform): OtaChannel {
  if (!mockListingTitle(listingId)) throw new ApiError(404, "Listing not found");
  const channel = buildMockOtaChannel(listingId, platform, "SYNCED", new Date().toISOString());
  let group = mockGroups.find((g) => g.listingId === listingId);
  if (!group) {
    group = { listingId, title: mockListingTitle(listingId), channels: [] };
    mockGroups.push(group);
  }
  const idx = group.channels.findIndex((c) => c.platform === platform);
  if (idx === -1) group.channels.push(channel);
  else group.channels[idx] = channel;
  return channel;
}

function hasMockChannel(listingId: string, platform: OtaPlatform): boolean {
  return !!mockGroups
    .find((g) => g.listingId === listingId)
    ?.channels.some((c) => c.platform === platform);
}

/** OTA channel management (`/api/ota/*`, PUBLISHING_MANAGER only). */
export const otaService = {
  async getChannels(): Promise<OtaChannelGroup[]> {
    if (USE_MOCKS) {
      await delay(200);
      return mockGroups.map((g) => ({ ...g, channels: [...g.channels] }));
    }
    const res = await apiClient.get<{ data: OtaChannelGroup[] }>("/ota/channels");
    return res.data;
  },

  /** The adapter mode the API runs; demo mode is always the sandbox, without webhooks. */
  async getAdapterInfo(): Promise<OtaAdapterInfo> {
    if (USE_MOCKS) {
      await delay(100);
      return { mode: "sandbox", webhooksEnabled: false, platforms: [...OTA_PLATFORMS] };
    }
    const res = await apiClient.get<{ data: OtaAdapterInfo }>("/ota/adapter");
    return res.data;
  },

  /** Credentials are passed through to the API and never stored client-side. */
  async connect(
    listingId: string,
    platform: OtaPlatform,
    credentials: OtaCredentials,
  ): Promise<OtaChannel> {
    if (USE_MOCKS) {
      await delay(800);
      return upsertMockChannel(listingId, platform);
    }
    const res = await apiClient.post<{ data: OtaChannel }>(`/ota/listings/${listingId}/connect`, {
      platform,
      credentials,
    });
    return res.data;
  },

  async resync(listingId: string, platform: OtaPlatform): Promise<OtaChannel> {
    if (USE_MOCKS) {
      await delay(800);
      if (!hasMockChannel(listingId, platform)) throw new ApiError(404, "Channel not connected.");
      return upsertMockChannel(listingId, platform);
    }
    const res = await apiClient.post<{ data: OtaChannel }>(`/ota/listings/${listingId}/resync`, {
      platform,
    });
    return res.data;
  },

  async disconnect(listingId: string, platform: OtaPlatform): Promise<void> {
    if (USE_MOCKS) {
      await delay(400);
      if (!hasMockChannel(listingId, platform)) throw new ApiError(404, "Channel not connected.");
      mockGroups = mockGroups
        .map((g) =>
          g.listingId === listingId
            ? { ...g, channels: g.channels.filter((c) => c.platform !== platform) }
            : g,
        )
        .filter((g) => g.channels.length > 0);
      return;
    }
    await apiClient.delete(`/ota/listings/${listingId}/${platform}`);
  },
};
