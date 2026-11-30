import { getQueueToken, getSharedConfigToken } from "@nestjs/bullmq";
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Test } from "@nestjs/testing";
import { OtaSync } from "@prisma/client";
import { Queue } from "bullmq";
import cookieParser from "cookie-parser";
import type { Socket } from "socket.io-client";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { CryptoService } from "../src/common/services/crypto.service";
import { OTA_ADAPTERS } from "../src/modules/ota/adapters/ota-adapter.registry";
import { buildOtaAdapters } from "../src/modules/ota/adapters/ota-adapters.provider";
import { signSandboxPayload } from "../src/modules/ota/adapters/sandbox-signature";
import { OTA_SYNC_QUEUE } from "../src/modules/ota/ota.constants";
import { bullRootOptions } from "../src/modules/ota/ota.module";
import { PrismaService } from "../src/prisma/prisma.service";
import { collect, connectAuthed, waitUntil } from "./realtime-helpers";

const PASSWORD = "Password123!";
const SUFFIX = "e2e-ota-webhooks";
const SECRET = "e2e-ota-webhook-secret-0123456789";
const ADMIN_EMAIL = `admin@${SUFFIX}.ro`;
const OTHER_ADMIN_EMAIL = `admin@${SUFFIX}-other.ro`;

type SandboxEvent = Record<string, unknown>;

interface WebhookSummary {
  received: number;
  processed: number;
  duplicates: number;
  ignored: number;
  failed: number;
  results: { eventId: string; status: string; bookingId?: string; message?: string }[];
}

// Needs Postgres AND Redis (`npm run db:up`). The adapters are the real sandbox factory fed a
// webhook secret; the BullMQ queues get their own prefix so this app's worker never shares jobs
// with another app (dev API / container) on the same Redis. A second app without the secret
// covers the 503.
describe("OTA webhooks (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const stamp = Date.now();
  const evt = (name: string): string => `${SUFFIX}-${stamp}-${name}`;
  const externalId = `sbx-airbnb-${SUFFIX}-${stamp}`;

  let orgId = "";
  let otherOrgId = "";
  let propertyId = "";
  let listingId = "";
  let channelId = "";
  let otherBookingId = "";
  let adminToken = "";
  const userIds: string[] = [];
  const sockets: Socket[] = [];

  async function createApp(secret: string, prefix: string): Promise<INestApplication> {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(OTA_ADAPTERS)
      .useFactory({
        inject: [ConfigService],
        factory: (config: ConfigService) =>
          buildOtaAdapters({
            get: (key: string): unknown =>
              ({ OTA_SANDBOX_WEBHOOK_SECRET: secret, OTA_SANDBOX_FAIL_PLATFORMS: "" })[key] ??
              config.get(key),
          } as ConfigService),
      })
      .overrideProvider(getSharedConfigToken())
      .useFactory({
        inject: [ConfigService],
        factory: (config: ConfigService) => ({ ...bullRootOptions(config), prefix }),
      })
      .compile();
    // rawBody: the receiver verifies the HMAC over the exact bytes (main.ts does the same).
    const created = moduleRef.createNestApplication({ rawBody: true });
    created.setGlobalPrefix("api");
    created.use(cookieParser());
    created.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    return created;
  }

  async function createOrg(name: string, subdomain: string): Promise<string> {
    const org = await prisma.organization.create({
      data: {
        name,
        cui: `${subdomain.toUpperCase()}-${stamp}`,
        legalForm: "SRL",
        registrationNumber: "J1",
        address: "a",
        city: "Cluj",
        county: "Cluj",
        contactEmail: `${subdomain}@e2e.ro`,
        contactPhone: "1",
        website: "https://ota",
        subdomain: `${subdomain}-${stamp}`,
        billingEmail: `${subdomain}@e2e.ro`,
        renewalDate: new Date(),
      },
    });
    return org.id;
  }

  async function seedAdmin(email: string, organizationId: string): Promise<string> {
    const passwordHash = await app.get(CryptoService).hashPassword(PASSWORD);
    const data = {
      passwordHash,
      firstName: "Webhook",
      lastName: "Admin",
      status: "ACTIVE" as const,
      role: "ORG_ADMIN" as const,
      organization_id: organizationId,
    };
    const user = await prisma.user.upsert({
      where: { email },
      update: data,
      create: { ...data, email, avatarInitials: "WA" },
    });
    userIds.push(user.id);
    return user.id;
  }

  async function login(email: string): Promise<string> {
    await prisma.userSession.deleteMany({ where: { user: { email } } });
    const res = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email, password: PASSWORD });
    expect(res.status).toBe(200);
    return res.body.token as string;
  }

  function sign(body: string, secret = SECRET, t?: number): string {
    return signSandboxPayload(secret, body, t);
  }

  function send(
    events: SandboxEvent[],
    options: { secret?: string; t?: number; platform?: string; target?: INestApplication } = {},
  ): request.Test {
    const body = JSON.stringify({ events });
    return request((options.target ?? app).getHttpServer())
      .post(`/api/ota/webhooks/${options.platform ?? "Airbnb"}`)
      .set("Content-Type", "application/json")
      .set("X-Ota-Signature", sign(body, options.secret, options.t))
      .send(body);
  }

  const reservation = (
    ref: string,
    arrival: string,
    departure: string,
    total = 450.4,
  ): SandboxEvent => ({
    id: ref,
    guest: { name: "Guest Webhook", email: "guest@webhook.example" },
    arrival,
    departure,
    total,
    currency: "RON",
  });

  const booked = (
    id: string,
    type: "booking.created" | "booking.modified",
    res: SandboxEvent,
    listing = externalId,
  ): SandboxEvent => ({ id, type, listing_id: listing, reservation: res });

  const summaryOf = (res: request.Response): WebhookSummary => res.body.data as WebhookSummary;

  const channel = (): Promise<OtaSync> =>
    prisma.otaSync.findUniqueOrThrow({ where: { id: channelId } });

  const bookingsByRef = (ref: string) =>
    prisma.booking.findMany({
      where: { organization_id: orgId, source: "Airbnb", externalRef: ref },
    });

  async function cleanup(): Promise<void> {
    const orgIds = [orgId, otherOrgId].filter(Boolean);
    await prisma.otaWebhookEvent.deleteMany({
      where: {
        OR: [
          { organization_id: { in: orgIds } },
          { eventId: { startsWith: `${SUFFIX}-${stamp}` } },
        ],
      },
    });
    await prisma.booking.deleteMany({ where: { organization_id: { in: orgIds } } });
    await prisma.listing.deleteMany({ where: { organization_id: { in: orgIds } } });
    await prisma.property.deleteMany({ where: { organization_id: { in: orgIds } } });
    await prisma.auditLog.deleteMany({
      where: { OR: [{ organization_id: { in: orgIds } }, { actor_id: { in: userIds } }] },
    });
    await prisma.notification.deleteMany({ where: { user_id: { in: userIds } } });
    await prisma.userSession.deleteMany({ where: { user_id: { in: userIds } } });
    await prisma.refreshToken.deleteMany({ where: { user_id: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  }

  beforeAll(async () => {
    app = await createApp(SECRET, `${SUFFIX}-${process.pid}`);
    await app.listen(0);
    prisma = app.get(PrismaService);

    orgId = await createOrg("E2E OTA Webhooks", SUFFIX);
    otherOrgId = await createOrg("E2E OTA Webhooks Other", `${SUFFIX}-other`);
    const adminId = await seedAdmin(ADMIN_EMAIL, orgId);
    const otherAdminId = await seedAdmin(OTHER_ADMIN_EMAIL, otherOrgId);

    const property = await prisma.property.create({
      data: {
        organization_id: orgId,
        owner_id: adminId,
        name: "Webhook Apartment",
        address: "addr",
        city: "Cluj",
        county: "Cluj",
        thumbnailUrl: "https://cdn.example/wh.jpg",
        propertyType: "Apartament",
      },
    });
    propertyId = property.id;
    const listing = await prisma.listing.create({
      data: {
        organization_id: orgId,
        property_id: propertyId,
        assigned_agent_id: adminId,
        title: "Webhook listing",
        status: "LIVE",
        otaPlatforms: ["Airbnb"],
      },
    });
    listingId = listing.id;
    // As if the sandbox push had already stored the channel's listing id.
    const sync = await prisma.otaSync.create({
      data: {
        organization_id: orgId,
        listing_id: listingId,
        platform: "Airbnb",
        state: "SYNCED",
        externalId,
      },
    });
    channelId = sync.id;

    // Another org's booking with the same channel reference: never touched by this org's events.
    const otherProperty = await prisma.property.create({
      data: {
        organization_id: otherOrgId,
        owner_id: otherAdminId,
        name: "Other Apartment",
        address: "addr",
        city: "Iasi",
        county: "Iasi",
        thumbnailUrl: "https://cdn.example/other.jpg",
        propertyType: "Apartament",
      },
    });
    const otherBooking = await prisma.booking.create({
      data: {
        organization_id: otherOrgId,
        property_id: otherProperty.id,
        guestName: "Other Guest",
        checkIn: new Date("2030-03-10T00:00:00Z"),
        checkOut: new Date("2030-03-13T00:00:00Z"),
        totalAmount: 100,
        source: "Airbnb",
        externalRef: "R-1",
      },
    });
    otherBookingId = otherBooking.id;

    adminToken = await login(ADMIN_EMAIL);
  });

  afterAll(async () => {
    for (const socket of sockets) socket.disconnect();
    if (prisma) await cleanup();
    if (app) {
      await app.get<Queue>(getQueueToken(OTA_SYNC_QUEUE)).obliterate({ force: true });
      await app.close();
    }
  });

  const auth = () => ({ Authorization: `Bearer ${adminToken}` });

  it("imports a signed booking.created: 200 processed, visible on GET /bookings with source + ref, pushes booking:changed and ota:sync-state", async () => {
    const socket = await connectAuthed(app, adminToken);
    sockets.push(socket);
    const bookingEvents = collect<{ bookingId: string; action: string }>(socket, "booking:changed");
    const syncEvents = collect<{ id: string }>(socket, "ota:sync-state");

    const res = await send([
      booked(evt("created"), "booking.created", reservation("R-1", "2030-03-10", "2030-03-13")),
    ]);
    expect(res.status).toBe(200);
    const summary = summaryOf(res);
    expect(summary).toMatchObject({ received: 1, processed: 1, duplicates: 0, failed: 0 });
    const bookingId = summary.results[0].bookingId;
    expect(bookingId).toEqual(expect.any(String));

    const list = await request(app.getHttpServer())
      .get(`/api/bookings?propertyId=${propertyId}`)
      .set(auth());
    expect(list.status).toBe(200);
    expect(list.body.data).toEqual([
      expect.objectContaining({
        id: bookingId,
        listing_id: listingId,
        source: "Airbnb",
        external_ref: "R-1",
        check_in: "2030-03-10",
        check_out: "2030-03-13",
        total_amount: 450,
        status: "CONFIRMED",
      }),
    ]);

    await waitUntil(() => bookingEvents.length > 0 && syncEvents.length > 0);
    expect(bookingEvents[0]).toMatchObject({ bookingId, action: "created" });
    expect(syncEvents[0]).toMatchObject({ id: channelId });
    expect((await channel()).lastSyncAt).not.toBeNull();
  });

  it("writes an ota.webhook.booking_import audit row with the org and no guest data", async () => {
    const row = await prisma.auditLog.findFirst({
      where: { organization_id: orgId, action: "ota.webhook.booking_import" },
    });
    expect(row).toMatchObject({ actor_id: null, entity: "Booking" });
    expect(row?.after).toEqual({ platform: "Airbnb", eventId: evt("created"), result: "created" });
    expect(JSON.stringify(row)).not.toMatch(/Guest Webhook|guest@webhook/);
  });

  it("answers the same event id again as a duplicate and keeps one booking", async () => {
    const res = await send([
      booked(evt("created"), "booking.created", reservation("R-1", "2030-03-10", "2030-03-13")),
    ]);
    expect(res.status).toBe(200);
    expect(summaryOf(res)).toMatchObject({ received: 1, duplicates: 1, processed: 0 });
    expect(await bookingsByRef("R-1")).toHaveLength(1);
  });

  it("booking.modified moves the dates", async () => {
    const res = await send([
      booked(
        evt("modified"),
        "booking.modified",
        reservation("R-1", "2030-03-11", "2030-03-15", 600),
      ),
    ]);
    expect(summaryOf(res)).toMatchObject({ processed: 1 });
    const [booking] = await bookingsByRef("R-1");
    expect(booking.checkIn.toISOString()).toBe("2030-03-11T00:00:00.000Z");
    expect(booking.checkOut.toISOString()).toBe("2030-03-15T00:00:00.000Z");
    expect(booking.totalAmount).toBe(600);
  });

  it("rejects an overlapping import: failed, nothing stored, channel lastError set (state unchanged)", async () => {
    const res = await send([
      booked(evt("overlap"), "booking.created", reservation("R-2", "2030-03-14", "2030-03-16")),
    ]);
    expect(res.status).toBe(200);
    expect(summaryOf(res)).toMatchObject({ failed: 1, processed: 0 });
    expect(await bookingsByRef("R-2")).toHaveLength(0);
    const ch = await channel();
    expect(ch.state).toBe("SYNCED");
    expect(ch.lastError).toMatch(/^Imported booking R-2 overlaps booking /);
    const event = await prisma.otaWebhookEvent.findUnique({
      where: { platform_eventId: { platform: "Airbnb", eventId: evt("overlap") } },
    });
    expect(event).toMatchObject({ status: "FAILED", organization_id: orgId });
  });

  it("handles booking.created and booking.modified of one reservation arriving in parallel as one booking", async () => {
    const [created, modified] = await Promise.all([
      send([
        booked(evt("race-c"), "booking.created", reservation("R-3", "2030-08-01", "2030-08-04")),
      ]),
      send([
        booked(evt("race-m"), "booking.modified", reservation("R-3", "2030-08-01", "2030-08-05")),
      ]),
    ]);
    expect(created.status).toBe(200);
    expect(modified.status).toBe(200);
    expect(summaryOf(created).processed + summaryOf(modified).processed).toBe(2);
    expect(await bookingsByRef("R-3")).toHaveLength(1);
  });

  it("POST /bookings with a taken (source, externalRef) → 409 BOOKING_EXTERNAL_REF_TAKEN", async () => {
    const res = await request(app.getHttpServer()).post("/api/bookings").set(auth()).send({
      propertyId,
      guestName: "Manual",
      checkIn: "2030-05-01",
      checkOut: "2030-05-03",
      totalAmount: 100,
      source: "Airbnb",
      externalRef: "R-1",
    });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("BOOKING_EXTERNAL_REF_TAKEN");
  });

  it("booking.cancelled cancels the booking with the channel's reason", async () => {
    const res = await send([
      {
        id: evt("cancelled"),
        type: "booking.cancelled",
        listing_id: externalId,
        reservation: { id: "R-1" },
        reason: "Guest cancelled",
      },
    ]);
    expect(summaryOf(res)).toMatchObject({ processed: 1 });
    const [booking] = await bookingsByRef("R-1");
    expect(booking).toMatchObject({ status: "CANCELLED", cancelReason: "Guest cancelled" });
    expect(
      await prisma.auditLog.count({
        where: { organization_id: orgId, action: "ota.webhook.booking_cancel" },
      }),
    ).toBe(1);
  });

  it("ignores a modification of the cancelled booking and an unknown listing", async () => {
    const res = await send([
      booked(
        evt("after-cancel"),
        "booking.modified",
        reservation("R-1", "2030-03-11", "2030-03-12"),
      ),
      booked(
        evt("unknown"),
        "booking.created",
        reservation("R-9", "2030-06-01", "2030-06-03"),
        "sbx-airbnb-nobody",
      ),
    ]);
    expect(summaryOf(res)).toMatchObject({ received: 2, ignored: 2 });
    expect(summaryOf(res).results.map((r) => r.message)).toEqual([
      "Booking cancelled",
      "Unknown listing",
    ]);
  });

  it("applies a listing.status error to the channel", async () => {
    const res = await send([
      {
        id: evt("status"),
        type: "listing.status",
        listing_id: externalId,
        status: "error",
        message: "Photos rejected",
      },
    ]);
    expect(summaryOf(res)).toMatchObject({ processed: 1 });
    expect(await channel()).toMatchObject({ state: "FAILED", lastError: "Photos rejected" });
  });

  it("rejects a bad signature and a stale timestamp with 401 INVALID_SIGNATURE, writing nothing", async () => {
    const bad = await send(
      [booked(evt("bad-sig"), "booking.created", reservation("R-5", "2030-07-01", "2030-07-02"))],
      {
        secret: "wrong-secret-wrong-secret",
      },
    );
    expect(bad.status).toBe(401);
    expect(bad.body.code).toBe("INVALID_SIGNATURE");

    const stale = await send(
      [booked(evt("stale"), "booking.created", reservation("R-5", "2030-07-01", "2030-07-02"))],
      { t: Math.floor(Date.now() / 1000) - 600 },
    );
    expect(stale.status).toBe(401);
    expect(
      await prisma.otaWebhookEvent.count({
        where: { eventId: { in: [evt("bad-sig"), evt("stale")] } },
      }),
    ).toBe(0);
  });

  it("answers 400 for a malformed payload and an unknown platform", async () => {
    const malformed = await send([{ id: evt("bad"), type: "nope", listing_id: externalId }]);
    expect(malformed.status).toBe(400);
    expect(malformed.body.code).toBe("VALIDATION_ERROR");

    const platform = await send([], { platform: "Trivago" });
    expect(platform.status).toBe(400);
  });

  it("leaves the other organization's booking with the same reference untouched", async () => {
    const other = await prisma.booking.findUniqueOrThrow({ where: { id: otherBookingId } });
    expect(other).toMatchObject({
      status: "CONFIRMED",
      checkIn: new Date("2030-03-10T00:00:00Z"),
      totalAmount: 100,
    });
  });

  it("answers 503 OTA_WEBHOOKS_DISABLED when no webhook secret is configured", async () => {
    const disabled = await createApp("", `${SUFFIX}-off-${process.pid}`);
    await disabled.init();
    try {
      const res = await send([], { target: disabled });
      expect(res.status).toBe(503);
      expect(res.body.code).toBe("OTA_WEBHOOKS_DISABLED");
    } finally {
      await disabled.get<Queue>(getQueueToken(OTA_SYNC_QUEUE)).obliterate({ force: true });
      await disabled.close();
    }
  });
});
