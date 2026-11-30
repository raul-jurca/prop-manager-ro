import { OtaPlatform } from "@prisma/client";
import { BookingsService } from "../bookings/bookings.service";
import { OtaAdapterRegistry } from "./adapters/ota-adapter.registry";
import { OtaWebhookEvent, OtaWebhookPayloadError } from "./adapters/ota-channel-adapter";
import { OtaRepository } from "./ota.repository";
import { OtaWebhooksRepository } from "./ota-webhooks.repository";
import { OtaWebhookRequestContext, OtaWebhooksService } from "./ota-webhooks.service";

const CHANNEL = {
  id: "sync-1",
  organization_id: "org-1",
  listing_id: "list-1",
  listing: { property_id: "prop-1" },
};

const RESERVATION = {
  externalRef: "R-1",
  guestName: "Ana Pop",
  guestEmail: "ana@example.com",
  checkIn: "2026-07-01",
  checkOut: "2026-07-04",
  totalAmount: 900,
  currency: "RON",
};

const UPSERT: OtaWebhookEvent = {
  eventId: "evt-1",
  type: "booking.upsert",
  externalListingId: "sbx-airbnb-list-1",
  booking: RESERVATION,
};

const CANCEL: OtaWebhookEvent = {
  eventId: "evt-2",
  type: "booking.cancel",
  externalListingId: "sbx-airbnb-list-1",
  externalRef: "R-1",
  reason: null,
};

const BOOKING = { id: "b1" };
const BODY = Buffer.from("{}");

describe("OtaWebhooksService", () => {
  const adapter = {
    platform: OtaPlatform.Airbnb,
    webhooksEnabled: true,
    verifyWebhook: jest.fn(),
    parseWebhook: jest.fn(),
  };
  const registry = { find: jest.fn() };
  const repo = {
    claimEvent: jest.fn(),
    finishEvent: jest.fn(),
    releaseEvent: jest.fn(),
    findChannelByExternalId: jest.fn(),
    writeAudit: jest.fn(),
  };
  const channels = { updateChannel: jest.fn() };
  const bookings = { importFromChannel: jest.fn(), cancelFromChannel: jest.fn() };
  const realtime = { emitOtaSyncState: jest.fn() };
  let service: OtaWebhooksService;

  const req = (rawBody: Buffer | null = BODY): OtaWebhookRequestContext => ({
    rawBody: rawBody ?? undefined,
    headers: { "x-ota-signature": "t=1,v1=ab" },
    ip: "10.0.0.1",
    userAgent: "jest",
  });

  const receive = (events: OtaWebhookEvent[]) => {
    adapter.parseWebhook.mockReturnValue(events);
    return service.receive(OtaPlatform.Airbnb, req());
  };

  beforeEach(() => {
    jest.resetAllMocks();
    adapter.webhooksEnabled = true;
    registry.find.mockReturnValue(adapter);
    adapter.verifyWebhook.mockReturnValue(true);
    let n = 0;
    repo.claimEvent.mockImplementation(() =>
      Promise.resolve({ status: "claimed", id: `row-${++n}` }),
    );
    repo.findChannelByExternalId.mockResolvedValue(CHANNEL);
    repo.finishEvent.mockResolvedValue(undefined);
    repo.writeAudit.mockResolvedValue(undefined);
    repo.releaseEvent.mockResolvedValue(undefined);
    channels.updateChannel.mockResolvedValue({ id: "sync-1", state: "SYNCED" });
    service = new OtaWebhooksService(
      registry as unknown as OtaAdapterRegistry,
      repo as unknown as OtaWebhooksRepository,
      channels as unknown as OtaRepository,
      bookings as unknown as BookingsService,
      realtime,
    );
  });

  describe("request checks", () => {
    it("answers 503 OTA_WEBHOOKS_DISABLED when the adapter has no secret", async () => {
      adapter.webhooksEnabled = false;
      await expect(service.receive(OtaPlatform.Airbnb, req())).rejects.toMatchObject({
        status: 503,
        response: { code: "OTA_WEBHOOKS_DISABLED" },
      });
      expect(adapter.verifyWebhook).not.toHaveBeenCalled();
    });

    it("answers 503 when no adapter serves the platform", async () => {
      registry.find.mockReturnValue(undefined);
      await expect(service.receive(OtaPlatform.VRBO, req())).rejects.toMatchObject({
        status: 503,
      });
    });

    it("answers 400 without a raw body", async () => {
      await expect(service.receive(OtaPlatform.Airbnb, req(null))).rejects.toMatchObject({
        status: 400,
        response: { code: "VALIDATION_ERROR" },
      });
      await expect(service.receive(OtaPlatform.Airbnb, req(Buffer.alloc(0)))).rejects.toMatchObject(
        { status: 400 },
      );
    });

    it("answers 401 INVALID_SIGNATURE on a bad signature and writes nothing", async () => {
      adapter.verifyWebhook.mockReturnValue(false);
      await expect(service.receive(OtaPlatform.Airbnb, req())).rejects.toMatchObject({
        status: 401,
        response: { code: "INVALID_SIGNATURE" },
      });
      expect(adapter.parseWebhook).not.toHaveBeenCalled();
      expect(repo.claimEvent).not.toHaveBeenCalled();
    });

    it("answers 400 VALIDATION_ERROR when the payload does not parse", async () => {
      adapter.parseWebhook.mockImplementation(() => {
        throw new OtaWebhookPayloadError("`events` must be a non-empty array");
      });
      await expect(service.receive(OtaPlatform.Airbnb, req())).rejects.toMatchObject({
        status: 400,
        response: { code: "VALIDATION_ERROR", message: "`events` must be a non-empty array" },
      });
    });
  });

  describe("events", () => {
    it("skips a duplicate event", async () => {
      repo.claimEvent.mockResolvedValue({ status: "duplicate" });
      const summary = await receive([UPSERT]);
      expect(summary).toMatchObject({ received: 1, duplicates: 1, processed: 0 });
      expect(summary.results).toEqual([{ eventId: "evt-1", status: "duplicate" }]);
      expect(repo.findChannelByExternalId).not.toHaveBeenCalled();
      expect(repo.finishEvent).not.toHaveBeenCalled();
    });

    it("ignores an event for an unknown listing, without an audit row", async () => {
      repo.findChannelByExternalId.mockResolvedValue(null);
      const summary = await receive([UPSERT]);
      expect(summary.results).toEqual([
        { eventId: "evt-1", status: "ignored", message: "Unknown listing" },
      ]);
      expect(repo.finishEvent).toHaveBeenCalledWith("row-1", {
        status: "IGNORED",
        error: "Unknown listing",
        organizationId: null,
        bookingId: null,
      });
      expect(repo.writeAudit).not.toHaveBeenCalled();
    });

    it("imports a new booking: PROCESSED, audit without PII, channel lastSyncAt + ota:sync-state", async () => {
      bookings.importFromChannel.mockResolvedValue({ result: "created", booking: BOOKING });
      const summary = await receive([UPSERT]);

      expect(summary).toMatchObject({ received: 1, processed: 1 });
      expect(summary.results).toEqual([{ eventId: "evt-1", status: "processed", bookingId: "b1" }]);
      expect(bookings.importFromChannel).toHaveBeenCalledWith({
        ...RESERVATION,
        organizationId: "org-1",
        propertyId: "prop-1",
        listingId: "list-1",
        source: "Airbnb",
      });
      expect(repo.finishEvent).toHaveBeenCalledWith("row-1", {
        status: "PROCESSED",
        error: null,
        organizationId: "org-1",
        bookingId: "b1",
      });
      expect(channels.updateChannel).toHaveBeenCalledWith("sync-1", "org-1", {
        lastSyncAt: expect.any(Date),
      });
      expect(realtime.emitOtaSyncState).toHaveBeenCalledWith("org-1", {
        id: "sync-1",
        state: "SYNCED",
      });
      expect(repo.writeAudit).toHaveBeenCalledWith({
        organizationId: "org-1",
        action: "ota.webhook.booking_import",
        entity: "Booking",
        entityId: "b1",
        after: { platform: "Airbnb", eventId: "evt-1", result: "created" },
        ipAddress: "10.0.0.1",
        userAgent: "jest",
      });
      expect(JSON.stringify(repo.writeAudit.mock.calls)).not.toMatch(/Ana|example\.com/);
    });

    it("records a modification as updated", async () => {
      bookings.importFromChannel.mockResolvedValue({ result: "updated", booking: BOOKING });
      const summary = await receive([UPSERT]);
      expect(summary.processed).toBe(1);
      expect(repo.writeAudit).toHaveBeenCalledWith(
        expect.objectContaining({ after: expect.objectContaining({ result: "updated" }) }),
      );
    });

    it("ignores a modification of a cancelled booking", async () => {
      bookings.importFromChannel.mockResolvedValue({
        result: "ignored",
        message: "Booking cancelled",
      });
      const summary = await receive([UPSERT]);
      expect(summary.results[0]).toEqual({
        eventId: "evt-1",
        status: "ignored",
        message: "Booking cancelled",
      });
      expect(channels.updateChannel).not.toHaveBeenCalled();
      expect(repo.writeAudit).not.toHaveBeenCalled();
    });

    it("fails an overlapping import: channel lastError (state unchanged) + ota:sync-state + audit", async () => {
      bookings.importFromChannel.mockResolvedValue({
        result: "overlap",
        conflictingBookingId: "b7",
        message: "Imported booking R-1 overlaps booking b7",
      });
      const summary = await receive([UPSERT]);

      expect(summary).toMatchObject({ failed: 1, processed: 0 });
      expect(channels.updateChannel).toHaveBeenCalledWith("sync-1", "org-1", {
        lastError: "Imported booking R-1 overlaps booking b7",
      });
      expect(realtime.emitOtaSyncState).toHaveBeenCalled();
      expect(repo.finishEvent).toHaveBeenCalledWith(
        "row-1",
        expect.objectContaining({ status: "FAILED", organizationId: "org-1" }),
      );
      expect(repo.writeAudit).toHaveBeenCalledWith(
        expect.objectContaining({
          entityId: "b7",
          after: { platform: "Airbnb", eventId: "evt-1", result: "overlap" },
        }),
      );
    });

    it("fails an invalid stay the same way", async () => {
      bookings.importFromChannel.mockResolvedValue({ result: "invalid", message: "bad stay" });
      const summary = await receive([UPSERT]);
      expect(summary.results[0]).toEqual({
        eventId: "evt-1",
        status: "failed",
        message: "bad stay",
      });
      expect(repo.writeAudit).toHaveBeenCalledWith(expect.objectContaining({ entityId: null }));
    });

    it("cancels a booking", async () => {
      bookings.cancelFromChannel.mockResolvedValue({ result: "cancelled", booking: BOOKING });
      const summary = await receive([CANCEL]);
      expect(summary.results).toEqual([{ eventId: "evt-2", status: "processed", bookingId: "b1" }]);
      expect(bookings.cancelFromChannel).toHaveBeenCalledWith({
        organizationId: "org-1",
        source: "Airbnb",
        externalRef: "R-1",
        reason: null,
      });
      expect(repo.writeAudit).toHaveBeenCalledWith(
        expect.objectContaining({ action: "ota.webhook.booking_cancel", entityId: "b1" }),
      );
    });

    it("ignores the cancel of an unknown reference", async () => {
      bookings.cancelFromChannel.mockResolvedValue({
        result: "ignored",
        message: "Unknown booking",
      });
      const summary = await receive([CANCEL]);
      expect(summary.ignored).toBe(1);
      expect(repo.writeAudit).not.toHaveBeenCalled();
    });

    it("applies a FAILED channel status with its message", async () => {
      const summary = await receive([
        {
          eventId: "evt-3",
          type: "channel.status",
          externalListingId: "x",
          state: "FAILED",
          message: "Photos rejected",
        },
      ]);
      expect(summary.processed).toBe(1);
      expect(channels.updateChannel).toHaveBeenCalledWith("sync-1", "org-1", {
        state: "FAILED",
        lastError: "Photos rejected",
      });
      expect(realtime.emitOtaSyncState).toHaveBeenCalled();
      expect(repo.writeAudit).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "ota.webhook.channel_status",
          entity: "OtaSync",
          entityId: "sync-1",
        }),
      );
    });

    it("applies a SYNCED channel status, clearing the error", async () => {
      await receive([
        {
          eventId: "evt-4",
          type: "channel.status",
          externalListingId: "x",
          state: "SYNCED",
          message: null,
        },
      ]);
      expect(channels.updateChannel).toHaveBeenCalledWith("sync-1", "org-1", {
        state: "SYNCED",
        lastSyncAt: expect.any(Date),
        lastError: null,
      });
    });

    it("defaults a FAILED status message to the platform", async () => {
      await receive([
        {
          eventId: "evt-5",
          type: "channel.status",
          externalListingId: "x",
          state: "FAILED",
          message: null,
        },
      ]);
      expect(channels.updateChannel).toHaveBeenCalledWith("sync-1", "org-1", {
        state: "FAILED",
        lastError: "Airbnb reported an error",
      });
    });

    it("counts a mixed batch", async () => {
      repo.claimEvent
        .mockResolvedValueOnce({ status: "claimed", id: "row-1" })
        .mockResolvedValueOnce({ status: "duplicate" })
        .mockResolvedValueOnce({ status: "claimed", id: "row-3" })
        .mockResolvedValueOnce({ status: "claimed", id: "row-4" });
      bookings.importFromChannel
        .mockResolvedValueOnce({ result: "created", booking: BOOKING })
        .mockResolvedValueOnce({ result: "overlap", conflictingBookingId: "b7", message: "m" });
      bookings.cancelFromChannel.mockResolvedValue({
        result: "ignored",
        message: "Unknown booking",
      });

      const summary = await receive([UPSERT, UPSERT, { ...UPSERT, eventId: "evt-9" }, CANCEL]);
      expect(summary).toMatchObject({
        received: 4,
        processed: 1,
        duplicates: 1,
        failed: 1,
        ignored: 1,
      });
      expect(summary.results.map((r) => r.status)).toEqual([
        "processed",
        "duplicate",
        "failed",
        "ignored",
      ]);
    });

    it("releases the claim and rethrows (500) on an unexpected failure, so a retry re-processes", async () => {
      const boom = new Error("db down");
      bookings.importFromChannel.mockRejectedValue(boom);

      await expect(receive([UPSERT])).rejects.toBe(boom);
      expect(repo.releaseEvent).toHaveBeenCalledWith("row-1");
      expect(repo.finishEvent).not.toHaveBeenCalled();
    });

    it("answers 409 OTA_EVENT_IN_PROGRESS while another request holds the event", async () => {
      repo.claimEvent.mockResolvedValue({ status: "in_progress" });

      await expect(receive([UPSERT])).rejects.toMatchObject({
        status: 409,
        response: { code: "OTA_EVENT_IN_PROGRESS" },
      });
      expect(repo.findChannelByExternalId).not.toHaveBeenCalled();
    });

    it("does not fail the event when the audit write fails", async () => {
      bookings.importFromChannel.mockResolvedValue({ result: "created", booking: BOOKING });
      repo.writeAudit.mockRejectedValue(new Error("audit down"));
      const summary = await receive([UPSERT]);
      expect(summary.processed).toBe(1);
    });
  });
});
