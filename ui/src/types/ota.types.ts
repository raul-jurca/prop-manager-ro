/** OTA platform names as the API (Prisma `OtaPlatform`) spells them. */
export type OtaPlatform = "Booking" | "Airbnb" | "VRBO" | "Expedia";

export type OtaSyncState = "PENDING" | "SYNCING" | "SYNCED" | "FAILED";

/** One listing ↔ platform connection (the API `OtaSync` row). */
export interface OtaChannel {
  id: string;
  organization_id: string;
  listing_id: string;
  platform: OtaPlatform;
  externalId: string | null;
  state: OtaSyncState;
  /** ISO date-time of the last successful sync. */
  lastSyncAt: string | null;
  lastError: string | null;
  created_at: string;
  updated_at: string;
}

/** `GET /ota/channels` — channels grouped by listing. */
export interface OtaChannelGroup {
  listingId: string;
  title: string;
  channels: OtaChannel[];
}

/** Channel-manager credentials sent on connect (never stored client-side). */
export type OtaCredentials = Record<string, unknown>;

/** Which OTA adapters the API runs (`mixed` = sandbox and live per platform); only `sandbox` ships today. */
export type OtaAdapterMode = "sandbox" | "live" | "mixed";

/** `GET /ota/adapter` — the API's adapter mode, webhook readiness and supported platforms. */
export interface OtaAdapterInfo {
  mode: OtaAdapterMode;
  /** True once every adapter can verify inbound webhooks (a webhook secret is set). */
  webhooksEnabled: boolean;
  platforms: OtaPlatform[];
}
