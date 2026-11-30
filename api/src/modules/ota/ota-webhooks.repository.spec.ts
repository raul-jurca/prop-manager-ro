import { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { OTA_WEBHOOK_RECLAIM_AFTER_MS, OtaWebhooksRepository } from "./ota-webhooks.repository";

function uniqueViolation(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
    code: "P2002",
    clientVersion: "test",
    meta: { target: ["platform", "eventId"] },
  });
}

describe("OtaWebhooksRepository", () => {
  const otaWebhookEvent = {
    create: jest.fn(),
    updateMany: jest.fn(),
    findUnique: jest.fn(),
    update: jest.fn(),
    deleteMany: jest.fn(),
  };
  const otaSync = { findUnique: jest.fn() };
  const auditLog = { create: jest.fn() };
  const prisma = { otaWebhookEvent, otaSync, auditLog } as unknown as PrismaService;
  const repo = new OtaWebhooksRepository(prisma);
  const now = new Date("2026-07-01T12:00:00.000Z");

  beforeEach(() => jest.resetAllMocks());

  it("claims a new event by inserting its dedupe row", async () => {
    otaWebhookEvent.create.mockResolvedValue({ id: "row-1" });

    expect(await repo.claimEvent("Booking", "evt-1", "booking.upsert", now)).toEqual({
      status: "claimed",
      id: "row-1",
    });
    expect(otaWebhookEvent.create).toHaveBeenCalledWith({
      data: { platform: "Booking", eventId: "evt-1", type: "booking.upsert", receivedAt: now },
      select: { id: true },
    });
    expect(otaWebhookEvent.updateMany).not.toHaveBeenCalled();
  });

  it("reports a finished event as a duplicate", async () => {
    otaWebhookEvent.create.mockRejectedValue(uniqueViolation());
    otaWebhookEvent.updateMany.mockResolvedValue({ count: 0 });
    otaWebhookEvent.findUnique.mockResolvedValue({ id: "row-1", status: "PROCESSED" });

    expect(await repo.claimEvent("Booking", "evt-1", "booking.upsert", now)).toEqual({
      status: "duplicate",
    });
    expect(otaWebhookEvent.updateMany).toHaveBeenCalledWith({
      where: {
        platform: "Booking",
        eventId: "evt-1",
        status: "PROCESSING",
        receivedAt: { lt: new Date(now.getTime() - OTA_WEBHOOK_RECLAIM_AFTER_MS) },
      },
      data: { receivedAt: now, error: null },
    });
  });

  it("reports a recent PROCESSING row (or one released meanwhile) as in_progress", async () => {
    otaWebhookEvent.create.mockRejectedValue(uniqueViolation());
    otaWebhookEvent.updateMany.mockResolvedValue({ count: 0 });
    otaWebhookEvent.findUnique.mockResolvedValueOnce({ id: "row-1", status: "PROCESSING" });
    expect(await repo.claimEvent("Booking", "evt-1", "t", now)).toEqual({ status: "in_progress" });

    otaWebhookEvent.findUnique.mockResolvedValueOnce(null);
    expect(await repo.claimEvent("Booking", "evt-1", "t", now)).toEqual({ status: "in_progress" });
  });

  it("re-claims a PROCESSING row older than 5 minutes", async () => {
    otaWebhookEvent.create.mockRejectedValue(uniqueViolation());
    otaWebhookEvent.updateMany.mockResolvedValue({ count: 1 });
    otaWebhookEvent.findUnique.mockResolvedValue({ id: "row-1", status: "PROCESSING" });

    expect(await repo.claimEvent("Booking", "evt-1", "booking.upsert", now)).toEqual({
      status: "claimed",
      id: "row-1",
    });
    expect(otaWebhookEvent.findUnique).toHaveBeenCalledWith({
      where: { platform_eventId: { platform: "Booking", eventId: "evt-1" } },
      select: { id: true, status: true },
    });
  });

  it("rethrows any other insert error", async () => {
    const boom = new Error("db down");
    otaWebhookEvent.create.mockRejectedValue(boom);
    await expect(repo.claimEvent("Booking", "evt-1", "t", now)).rejects.toBe(boom);
  });

  it("finishEvent records status, error, org, booking and processedAt", async () => {
    await repo.finishEvent("row-1", {
      status: "PROCESSED",
      organizationId: "org-1",
      bookingId: "b1",
    });
    expect(otaWebhookEvent.update).toHaveBeenCalledWith({
      where: { id: "row-1" },
      data: {
        status: "PROCESSED",
        error: null,
        organization_id: "org-1",
        bookingId: "b1",
        processedAt: expect.any(Date),
      },
    });
  });

  it("releaseEvent deletes the claim only while it is still PROCESSING", async () => {
    await repo.releaseEvent("row-1");
    expect(otaWebhookEvent.deleteMany).toHaveBeenCalledWith({
      where: { id: "row-1", status: "PROCESSING" },
    });
  });

  it("finds the channel by its unique (platform, externalId) with the listing's property", async () => {
    otaSync.findUnique.mockResolvedValue(null);
    expect(await repo.findChannelByExternalId("Airbnb", "sbx-airbnb-l1")).toBeNull();
    expect(otaSync.findUnique).toHaveBeenCalledWith({
      where: { platform_externalId: { platform: "Airbnb", externalId: "sbx-airbnb-l1" } },
      select: {
        id: true,
        organization_id: true,
        listing_id: true,
        listing: { select: { property_id: true } },
      },
    });
  });

  it("writes the audit row with the organization and no actor", async () => {
    await repo.writeAudit({
      organizationId: "org-1",
      action: "ota.webhook.booking_import",
      entity: "Booking",
      entityId: "b1",
      after: { platform: "Airbnb", eventId: "evt-1", result: "created" },
      ipAddress: "10.0.0.1",
      userAgent: null,
    });
    expect(auditLog.create).toHaveBeenCalledWith({
      data: {
        organization_id: "org-1",
        actor_id: null,
        action: "ota.webhook.booking_import",
        entity: "Booking",
        entityId: "b1",
        after: { platform: "Airbnb", eventId: "evt-1", result: "created" },
        ipAddress: "10.0.0.1",
        userAgent: null,
      },
    });
  });
});
