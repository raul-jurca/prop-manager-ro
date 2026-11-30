import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { otaService } from "@/services/ota.service";
import type { OtaChannelGroup, OtaCredentials, OtaPlatform } from "@/types/ota.types";

export const otaKeys = {
  channels: ["ota", "channels"] as const,
  /** Outside the `["ota"]` prefix: channel mutations and socket events never refetch it. */
  adapter: ["ota-adapter"] as const,
};

/** How often `/ota/channels` is re-fetched while a push is in flight. */
export const OTA_POLL_INTERVAL_MS = 3000;

/** True while any channel is still being pushed (`PENDING` or `SYNCING`). */
export function shouldPollOta(groups: readonly OtaChannelGroup[] | undefined): boolean {
  return !!groups?.some((g) =>
    g.channels.some((c) => c.state === "PENDING" || c.state === "SYNCING"),
  );
}

export function useOtaChannels() {
  return useQuery({
    queryKey: otaKeys.channels,
    queryFn: () => otaService.getChannels(),
    // No realtime client yet: poll until every push settled.
    refetchInterval: (query) => (shouldPollOta(query.state.data) ? OTA_POLL_INTERVAL_MS : false),
  });
}

/** The API's adapter mode (`/manager/ota` "Sandbox" badge); it only changes with a redeploy. */
export function useOtaAdapterInfo() {
  return useQuery({
    queryKey: otaKeys.adapter,
    queryFn: () => otaService.getAdapterInfo(),
    // Changes only with an API redeploy.
    staleTime: Infinity,
  });
}

interface OtaChannelInput {
  listingId: string;
  platform: OtaPlatform;
}

function invalidateOta(qc: ReturnType<typeof useQueryClient>) {
  return qc.invalidateQueries({ queryKey: ["ota"] });
}

export function useConnectOta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      listingId,
      platform,
      credentials,
    }: OtaChannelInput & { credentials: OtaCredentials }) =>
      otaService.connect(listingId, platform, credentials),
    onSuccess: () => invalidateOta(qc),
  });
}

export function useResyncOta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ listingId, platform }: OtaChannelInput) =>
      otaService.resync(listingId, platform),
    onSuccess: () => invalidateOta(qc),
  });
}

export function useDisconnectOta() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ listingId, platform }: OtaChannelInput) =>
      otaService.disconnect(listingId, platform),
    onSuccess: () => invalidateOta(qc),
  });
}
