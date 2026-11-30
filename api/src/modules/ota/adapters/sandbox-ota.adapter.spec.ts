import { OtaAdapterError, OtaListingSnapshot, OtaWebhookPayloadError } from "./ota-channel-adapter";
import { SANDBOX_MAX_WEBHOOK_EVENTS, SandboxOtaAdapter } from "./sandbox-ota.adapter";
import { signSandboxPayload } from "./sandbox-signature";

const SECRET = "sandbox-test-secret-123";
const NOW_S = 1_800_000_000;

const LISTING: OtaListingSnapshot = {
  listingId: "list-1",
  organizationId: "org-1",
  title: "Vila",
  description: null,
  propertyName: "Vila Oana",
  city: "Cluj",
  basePrice: 280,
  currency: "RON",
  photoUrls: ["https://p/1.jpg"],
  amenities: [],
};

function build(overrides: Partial<ConstructorParameters<typeof SandboxOtaAdapter>[1]> = {}) {
  return new SandboxOtaAdapter("Booking", {
    failPlatforms: [],
    latencyMs: 0,
    webhookSecret: SECRET,
    now: () => NOW_S * 1000,
    ...overrides,
  });
}

const push = (
  adapter: SandboxOtaAdapter,
  input: Partial<Parameters<SandboxOtaAdapter["pushListing"]>[0]> = {},
) =>
  adapter.pushListing({
    otaSyncId: "ota-1",
    trigger: "publish",
    externalId: null,
    listing: LISTING,
    ...input,
  });

function request(body: unknown, header?: string) {
  const rawBody = Buffer.from(typeof body === "string" ? body : JSON.stringify(body));
  return {
    rawBody,
    headers: { "x-ota-signature": header ?? signSandboxPayload(SECRET, rawBody, NOW_S) },
  };
}

const RESERVATION = {
  id: "R1",
  guest: { name: "Ana Pop", email: "ana@example.com" },
  arrival: "2026-12-10",
  departure: "2026-12-12",
  total: 450.6,
  currency: "RON",
};

describe("SandboxOtaAdapter", () => {
  it("is a sandbox adapter for its platform", () => {
    const adapter = build();
    expect(adapter.platform).toBe("Booking");
    expect(adapter.mode).toBe("sandbox");
    expect(adapter.webhooksEnabled).toBe(true);
    expect(build({ webhookSecret: null }).webhooksEnabled).toBe(false);
  });

  describe("pushListing", () => {
    it("returns a stable sbx-<platform>-<listing> externalId", async () => {
      await expect(push(build())).resolves.toEqual({ externalId: "sbx-booking-list-1" });
      await expect(push(build())).resolves.toEqual({ externalId: "sbx-booking-list-1" });
    });

    it("keeps an externalId the channel already has", async () => {
      await expect(push(build(), { externalId: "ext-9" })).resolves.toEqual({
        externalId: "ext-9",
      });
    });

    it("throws a retryable error for a platform in the fail list", async () => {
      const error = await push(build({ failPlatforms: ["Booking"] })).catch((e: unknown) => e);
      expect(error).toBeInstanceOf(OtaAdapterError);
      expect(error).toMatchObject({
        message: "Sandbox: Booking rejected the listing",
        retryable: true,
      });
      await expect(push(build({ failPlatforms: ["Airbnb"] }))).resolves.toBeDefined();
    });

    it.each([
      ["no title", { ...LISTING, title: "  " }],
      ["no photos", { ...LISTING, photoUrls: [] }],
    ])("throws a non-retryable error for %s", async (_label, listing) => {
      await expect(push(build(), { listing })).rejects.toMatchObject({
        message: "Sandbox: listing has no title/photos",
        retryable: false,
      });
    });

    it("waits OTA_SANDBOX_LATENCY_MS before answering", async () => {
      jest.useFakeTimers();
      try {
        let settled = false;
        const pending = push(build({ latencyMs: 1000 })).then(() => (settled = true));
        await jest.advanceTimersByTimeAsync(999);
        expect(settled).toBe(false);
        await jest.advanceTimersByTimeAsync(1);
        await pending;
        expect(settled).toBe(true);
      } finally {
        jest.useRealTimers();
      }
    });
  });

  it("unpublishListing is a no-op that resolves", async () => {
    await expect(
      build().unpublishListing({ externalId: "sbx-booking-list-1", organizationId: "org-1" }),
    ).resolves.toBeUndefined();
  });

  describe("verifyWebhook", () => {
    const body = { events: [] };

    it("accepts a correctly signed, fresh request", () => {
      expect(build().verifyWebhook(request(body))).toBe(true);
    });

    it("rejects a wrong secret, a tampered body, a stale t, malformed / missing headers", () => {
      const adapter = build();
      const raw = Buffer.from(JSON.stringify(body));
      expect(
        adapter.verifyWebhook(request(body, signSandboxPayload("wrong-secret-12345", raw, NOW_S))),
      ).toBe(false);
      const signed = request(body);
      expect(adapter.verifyWebhook({ ...signed, rawBody: Buffer.from('{"events":[{}]}') })).toBe(
        false,
      );
      expect(
        adapter.verifyWebhook(request(body, signSandboxPayload(SECRET, raw, NOW_S - 301))),
      ).toBe(false);
      expect(adapter.verifyWebhook(request(body, "t=1,v2=abc"))).toBe(false);
      expect(adapter.verifyWebhook({ rawBody: raw, headers: {} })).toBe(false);
    });

    it("rejects a signature of another length without throwing", () => {
      const req = request(body, `t=${NOW_S},v1=abcd`);
      expect(() => build().verifyWebhook(req)).not.toThrow();
      expect(build().verifyWebhook(req)).toBe(false);
    });

    it("rejects everything when no secret is configured", () => {
      expect(build({ webhookSecret: null }).verifyWebhook(request(body))).toBe(false);
    });
  });

  describe("parseWebhook", () => {
    const parse = (body: unknown) => build().parseWebhook(request(body));

    it("maps booking.created / booking.modified to booking.upsert, rounding the total", () => {
      const events = parse({
        events: [
          { id: "evt_1", type: "booking.created", listing_id: "sbx-1", reservation: RESERVATION },
          {
            id: "evt_2",
            type: "booking.modified",
            listing_id: "sbx-1",
            reservation: { ...RESERVATION, guest: { name: "Ana Pop" }, total: 100.4 },
          },
        ],
      });
      expect(events).toEqual([
        {
          eventId: "evt_1",
          type: "booking.upsert",
          externalListingId: "sbx-1",
          booking: {
            externalRef: "R1",
            guestName: "Ana Pop",
            guestEmail: "ana@example.com",
            checkIn: "2026-12-10",
            checkOut: "2026-12-12",
            totalAmount: 451,
            currency: "RON",
          },
        },
        expect.objectContaining({
          eventId: "evt_2",
          type: "booking.upsert",
          booking: expect.objectContaining({ guestEmail: null, totalAmount: 100 }),
        }),
      ]);
    });

    it("maps booking.cancelled to booking.cancel", () => {
      expect(
        parse({
          events: [
            {
              id: "evt_3",
              type: "booking.cancelled",
              listing_id: "sbx-1",
              reservation: { id: "R1" },
              reason: "Guest cancelled",
            },
            {
              id: "evt_4",
              type: "booking.cancelled",
              listing_id: "sbx-1",
              reservation: { id: "R2" },
            },
          ],
        }),
      ).toEqual([
        {
          eventId: "evt_3",
          type: "booking.cancel",
          externalListingId: "sbx-1",
          externalRef: "R1",
          reason: "Guest cancelled",
        },
        {
          eventId: "evt_4",
          type: "booking.cancel",
          externalListingId: "sbx-1",
          externalRef: "R2",
          reason: null,
        },
      ]);
    });

    it("maps listing.status active / error to channel.status SYNCED / FAILED", () => {
      expect(
        parse({
          events: [
            { id: "evt_5", type: "listing.status", listing_id: "sbx-1", status: "active" },
            {
              id: "evt_6",
              type: "listing.status",
              listing_id: "sbx-1",
              status: "error",
              message: "Photos rejected",
            },
          ],
        }),
      ).toEqual([
        {
          eventId: "evt_5",
          type: "channel.status",
          externalListingId: "sbx-1",
          state: "SYNCED",
          message: null,
        },
        {
          eventId: "evt_6",
          type: "channel.status",
          externalListingId: "sbx-1",
          state: "FAILED",
          message: "Photos rejected",
        },
      ]);
    });

    it(`rejects more than ${SANDBOX_MAX_WEBHOOK_EVENTS} events`, () => {
      const event = { id: "e", type: "listing.status", listing_id: "sbx-1", status: "active" };
      expect(() =>
        parse({ events: Array.from({ length: SANDBOX_MAX_WEBHOOK_EVENTS + 1 }, () => event) }),
      ).toThrow(OtaWebhookPayloadError);
      expect(
        parse({ events: Array.from({ length: SANDBOX_MAX_WEBHOOK_EVENTS }, () => event) }),
      ).toHaveLength(SANDBOX_MAX_WEBHOOK_EVENTS);
    });

    const booking = (reservation: Record<string, unknown>) => ({
      events: [
        {
          id: "e",
          type: "booking.created",
          listing_id: "sbx-1",
          reservation: { ...RESERVATION, ...reservation },
        },
      ],
    });

    it.each([
      ["non-JSON", "not json"],
      ["a non-object body", [1, 2]],
      ["no events", {}],
      ["an empty events array", { events: [] }],
      ["an unknown type", { events: [{ id: "e", type: "booking.paid", listing_id: "sbx-1" }] }],
      ["a missing id", { events: [{ type: "listing.status", listing_id: "x", status: "active" }] }],
      ["a missing listing_id", { events: [{ id: "e", type: "listing.status", status: "active" }] }],
      [
        "a bad status",
        { events: [{ id: "e", type: "listing.status", listing_id: "x", status: "on" }] },
      ],
      ["no reservation", { events: [{ id: "e", type: "booking.created", listing_id: "x" }] }],
      ["a malformed arrival", booking({ arrival: "2026-12-1" })],
      ["an impossible departure", booking({ departure: "2026-02-30" })],
      ["a negative total", booking({ total: -1 })],
      ["a string total", booking({ total: "450" })],
      ["a bad currency", booking({ currency: "lei" })],
      ["no guest name", booking({ guest: { email: "a@b.ro" } })],
    ])("throws OtaWebhookPayloadError for %s", (_label, body) => {
      expect(() => parse(body)).toThrow(OtaWebhookPayloadError);
    });
  });
});
