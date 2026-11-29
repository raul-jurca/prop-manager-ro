import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { Role } from "@prisma/client";
import cookieParser from "cookie-parser";
import type { Socket } from "socket.io-client";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { CryptoService } from "../src/common/services/crypto.service";
import { PrismaService } from "../src/prisma/prisma.service";
import { connectAuthed, nextEvent, waitUntil } from "./realtime-helpers";

const PASSWORD = "Password123!";
const SUFFIX = "e2e-bookings";
const OTHER_SUFFIX = "e2e-bookings-other";
const email = (local: string): string => `${local}@${SUFFIX}.ro`;

type Local = "sysadmin" | "orgadmin" | "manager" | "agent" | "owner" | "owner2" | "otheradmin";

interface BookingBody {
  id: string;
  property_id: string;
  property_name: string;
  listing_id: string | null;
  check_in: string;
  check_out: string;
  nights: number;
  status: string;
  cancelled_at: string | null;
  cancel_reason: string | null;
}

describe("Bookings (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let orgId: string;
  let otherOrgId: string;
  const userIds = {} as Record<Local, string>;
  const tokens = {} as Record<Local, string>;
  const sockets: Socket[] = [];
  // Properties: A (owner), B (owner2), X (other org). Listing LA on A, LB on B.
  let propA: string;
  let propB: string;
  let propX: string;
  let listingA: string;
  let listingB: string;
  let otherOrgBooking: string;

  const http = () => request(app.getHttpServer());
  const auth = (who: Local) => ({ Authorization: `Bearer ${tokens[who]}` });

  async function login(local: Local): Promise<string> {
    await prisma.userSession.deleteMany({ where: { user_id: userIds[local] } });
    const res = await http()
      .post("/api/auth/login")
      .send({ email: email(local), password: PASSWORD });
    expect(res.status).toBe(200);
    return res.body.token as string;
  }

  function create(body: Record<string, unknown>, who: Local = "orgadmin") {
    return http().post("/api/bookings").set(auth(who)).send(body);
  }

  async function upsertOrg(subdomain: string): Promise<string> {
    const org = await prisma.organization.upsert({
      where: { subdomain },
      update: {},
      create: {
        name: `${subdomain} SRL`,
        cui: `RO${subdomain}`,
        legalForm: "SRL",
        registrationNumber: "J40/9990/2026",
        address: "Str. Test 1",
        city: "Cluj",
        county: "Cluj",
        contactEmail: `contact@${subdomain}.ro`,
        contactPhone: "+40700000010",
        website: `https://${subdomain}.ro`,
        subdomain,
        billingEmail: `billing@${subdomain}.ro`,
        renewalDate: new Date("2027-01-01T00:00:00.000Z"),
        status: "ACTIVE",
        currentUserCount: 6,
      },
    });
    return org.id;
  }

  async function cleanup(): Promise<void> {
    const orgIds = [orgId, otherOrgId].filter(Boolean);
    if (orgIds.length === 0) return;
    const scope = { organization_id: { in: orgIds } };
    const ids = Object.values(userIds).filter(Boolean);
    await prisma.booking.deleteMany({ where: scope });
    await prisma.listing.deleteMany({ where: scope });
    await prisma.property.deleteMany({ where: scope });
    await prisma.notification.deleteMany({ where: { user_id: { in: ids } } });
    await prisma.auditLog.deleteMany({
      where: { OR: [{ organization_id: { in: orgIds } }, { actor_id: { in: ids } }] },
    });
    await prisma.userSession.deleteMany({ where: { user_id: { in: ids } } });
    await prisma.refreshToken.deleteMany({ where: { user_id: { in: ids } } });
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api");
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.listen(0);

    prisma = app.get(PrismaService);
    const passwordHash = await app.get(CryptoService).hashPassword(PASSWORD);
    orgId = await upsertOrg(SUFFIX);
    otherOrgId = await upsertOrg(OTHER_SUFFIX);
    await cleanup();

    const seeds: Array<{ local: Local; role: Role; org: string | null }> = [
      { local: "sysadmin", role: "SYSTEM_ADMINISTRATOR", org: null },
      { local: "orgadmin", role: "ORG_ADMIN", org: orgId },
      { local: "manager", role: "PUBLISHING_MANAGER", org: orgId },
      { local: "agent", role: "AGENT", org: orgId },
      { local: "owner", role: "OWNER", org: orgId },
      { local: "owner2", role: "OWNER", org: orgId },
      { local: "otheradmin", role: "ORG_ADMIN", org: otherOrgId },
    ];
    for (const seed of seeds) {
      const user = await prisma.user.upsert({
        where: { email: email(seed.local) },
        update: { passwordHash, status: "ACTIVE", role: seed.role, organization_id: seed.org },
        create: {
          email: email(seed.local),
          passwordHash,
          firstName: "Bookings",
          lastName: seed.local,
          avatarInitials: "BK",
          role: seed.role,
          status: "ACTIVE",
          organization_id: seed.org,
        },
      });
      userIds[seed.local] = user.id;
    }

    const property = (organization_id: string, owner_id: string, name: string) =>
      prisma.property.create({
        data: {
          organization_id,
          owner_id,
          name,
          address: "Str. Test 1",
          city: "Cluj",
          county: "Cluj",
          thumbnailUrl: "",
          propertyType: "Apartament",
        },
      });
    propA = (await property(orgId, userIds.owner, "Booking A")).id;
    propB = (await property(orgId, userIds.owner2, "Booking B")).id;
    propX = (await property(otherOrgId, userIds.otheradmin, "Other org")).id;

    const listing = (property_id: string, title: string) =>
      prisma.listing.create({
        data: { organization_id: orgId, property_id, assigned_agent_id: userIds.agent, title },
      });
    listingA = (await listing(propA, "Listing A")).id;
    listingB = (await listing(propB, "Listing B")).id;
    await prisma.listingCalendarBlock.create({
      data: {
        organization_id: orgId,
        listing_id: listingA,
        startDate: new Date("2031-03-20T00:00:00.000Z"),
        endDate: new Date("2031-03-21T00:00:00.000Z"),
        reason: "Maintenance",
      },
    });
    otherOrgBooking = (
      await prisma.booking.create({
        data: {
          organization_id: otherOrgId,
          property_id: propX,
          guestName: "Other",
          checkIn: new Date("2031-03-01T00:00:00.000Z"),
          checkOut: new Date("2031-03-03T00:00:00.000Z"),
          totalAmount: 100,
        },
      })
    ).id;

    for (const local of Object.keys(userIds) as Local[]) {
      tokens[local] = await login(local);
    }
  });

  afterEach(() => {
    for (const socket of sockets.splice(0)) {
      socket.disconnect();
    }
  });

  afterAll(async () => {
    if (orgId && otherOrgId) {
      await cleanup();
      await prisma.user.deleteMany({ where: { id: { in: Object.values(userIds) } } });
      await prisma.organization.deleteMany({ where: { id: { in: [orgId, otherOrgId] } } });
    }
    await app?.close();
  });

  let first: BookingBody;

  it("creates a booking (201), audits booking.create with its id and emits booking:changed", async () => {
    const socket = await connectAuthed(app, tokens.agent);
    sockets.push(socket);
    const changed = nextEvent<{ bookingId: string; propertyId: string; action: string }>(
      socket,
      "booking:changed",
    );

    const res = await create({
      propertyId: propA,
      listingId: listingA,
      guestName: "  Ana Pop ",
      guestEmail: "ana@example.com",
      checkIn: "2031-03-05",
      checkOut: "2031-03-08",
      totalAmount: 900,
      source: "Airbnb",
    });

    expect(res.status).toBe(201);
    first = res.body.data as BookingBody;
    expect(first).toMatchObject({
      property_id: propA,
      property_name: "Booking A",
      listing_id: listingA,
      guest_name: "Ana Pop",
      check_in: "2031-03-05",
      check_out: "2031-03-08",
      nights: 3,
      total_amount: 900,
      currency: "RON",
      source: "Airbnb",
      status: "CONFIRMED",
      cancelled_at: null,
    });
    expect(await changed).toEqual({ bookingId: first.id, propertyId: propA, action: "created" });
    await waitUntil(
      async () =>
        (await prisma.auditLog.count({
          where: { action: "booking.create", entity: "Booking", entityId: first.id },
        })) === 1,
    );
  });

  it("rejects an overlapping stay with 409 BOOKING_OVERLAP", async () => {
    const res = await create({
      propertyId: propA,
      guestName: "Overlap",
      checkIn: "2031-03-07",
      checkOut: "2031-03-09",
      totalAmount: 100,
    });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({
      statusCode: 409,
      code: "BOOKING_OVERLAP",
      conflictingBookingId: first.id,
    });
  });

  it("allows a back-to-back stay and the same dates on another property", async () => {
    const backToBack = await create({
      propertyId: propA,
      guestName: "Next guest",
      checkIn: "2031-03-08",
      checkOut: "2031-03-10",
      totalAmount: 500,
    });
    expect(backToBack.status).toBe(201);
    const otherProperty = await create(
      {
        propertyId: propB,
        guestName: "Owner2 guest",
        checkIn: "2031-03-05",
        checkOut: "2031-03-08",
        totalAmount: 700,
      },
      "manager",
    );
    expect(otherProperty.status).toBe(201);
  });

  it("validates the property, the listing and the body", async () => {
    const base = { guestName: "X", checkIn: "2031-04-01", checkOut: "2031-04-02", totalAmount: 1 };
    expect((await create({ ...base, propertyId: "missing" })).status).toBe(404);
    expect((await create({ ...base, propertyId: propX })).status).toBe(404);
    const wrongListing = await create({ ...base, propertyId: propA, listingId: listingB });
    expect(wrongListing.status).toBe(400);
    expect(wrongListing.body.code).toBe("VALIDATION_ERROR");
    const reversed = await create({ ...base, propertyId: propA, checkOut: "2031-03-31" });
    expect(reversed.status).toBe(400);
    expect((await create({ ...base, propertyId: propA, status: "CANCELLED" })).status).toBe(400);
  });

  it("lists with filters and pagination meta", async () => {
    const all = await http().get("/api/bookings").set(auth("orgadmin"));
    expect(all.status).toBe(200);
    expect(all.body.meta).toEqual({ total: 3, page: 1, limit: 20 });
    const checkIns = (all.body.data as BookingBody[]).map((b) => b.check_in);
    expect(checkIns).toEqual([...checkIns].sort());

    const byProperty = await http().get(`/api/bookings?propertyId=${propB}`).set(auth("orgadmin"));
    expect((byProperty.body.data as BookingBody[]).map((b) => b.property_id)).toEqual([propB]);

    const byRange = await http()
      .get("/api/bookings?from=2031-03-09&to=2031-03-31")
      .set(auth("orgadmin"));
    expect((byRange.body.data as BookingBody[]).map((b) => b.check_in)).toEqual(["2031-03-08"]);

    const byListing = await http().get(`/api/bookings?listingId=${listingA}`).set(auth("orgadmin"));
    expect((byListing.body.data as BookingBody[]).map((b) => b.id)).toEqual([first.id]);

    const page2 = await http().get("/api/bookings?page=2&limit=2").set(auth("orgadmin"));
    expect(page2.body.meta).toEqual({ total: 3, page: 2, limit: 2 });
    expect(page2.body.data).toHaveLength(1);

    const cancelled = await http().get("/api/bookings?status=CANCELLED").set(auth("orgadmin"));
    expect(cancelled.body.meta.total).toBe(0);
    expect((await http().get("/api/bookings?status=NOPE").set(auth("orgadmin"))).status).toBe(400);
  });

  it("scopes OWNER reads to their own properties (404 for another owner's booking)", async () => {
    const mine = await http().get("/api/bookings").set(auth("owner"));
    expect(mine.body.meta.total).toBe(2);
    expect((mine.body.data as BookingBody[]).every((b) => b.property_id === propA)).toBe(true);

    const theirs = await http().get("/api/bookings").set(auth("owner2"));
    const theirId = (theirs.body.data as BookingBody[])[0].id;
    expect(theirs.body.meta.total).toBe(1);

    expect((await http().get(`/api/bookings/${theirId}`).set(auth("owner"))).status).toBe(404);
    const own = await http().get(`/api/bookings/${first.id}`).set(auth("owner"));
    expect(own.status).toBe(200);
    expect(own.body.data.id).toBe(first.id);
  });

  it("lets AGENT read but not write, and OWNER not write", async () => {
    expect((await http().get(`/api/bookings/${first.id}`).set(auth("agent"))).status).toBe(200);
    const body = {
      propertyId: propA,
      guestName: "Nope",
      checkIn: "2031-05-01",
      checkOut: "2031-05-02",
      totalAmount: 1,
    };
    expect((await create(body, "agent")).status).toBe(403);
    expect((await create(body, "owner")).status).toBe(403);
    expect(
      (await http().post(`/api/bookings/${first.id}/cancel`).set(auth("agent")).send({})).status,
    ).toBe(403);
  });

  it("hides another organization's bookings (404)", async () => {
    expect(
      (await http().get(`/api/bookings/${otherOrgBooking}`).set(auth("orgadmin"))).status,
    ).toBe(404);
    expect(
      (await http().patch(`/api/bookings/${otherOrgBooking}`).set(auth("orgadmin")).send({}))
        .status,
    ).toBe(404);
    expect((await http().get(`/api/bookings/${first.id}`).set(auth("otheradmin"))).status).toBe(
      404,
    );
  });

  it("PATCH updates fields and dates, re-checking the overlap excluding itself", async () => {
    const res = await http()
      .patch(`/api/bookings/${first.id}`)
      .set(auth("manager"))
      .send({ checkIn: "2031-03-04", guestEmail: null, totalAmount: 1200 });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      check_in: "2031-03-04",
      check_out: "2031-03-08",
      nights: 4,
      guest_email: null,
      total_amount: 1200,
    });

    const overlap = await http()
      .patch(`/api/bookings/${first.id}`)
      .set(auth("manager"))
      .send({ checkOut: "2031-03-09" });
    expect(overlap.status).toBe(409);
    expect(overlap.body.code).toBe("BOOKING_OVERLAP");

    const reversed = await http()
      .patch(`/api/bookings/${first.id}`)
      .set(auth("manager"))
      .send({ checkOut: "2031-03-04" });
    expect(reversed.status).toBe(400);

    await waitUntil(
      async () =>
        (await prisma.auditLog.count({
          where: { action: "booking.update", entityId: first.id },
        })) >= 1,
    );
  });

  it("cancels once (200), a second cancel is 409 and the stay no longer blocks", async () => {
    const res = await http()
      .post(`/api/bookings/${first.id}/cancel`)
      .set(auth("orgadmin"))
      .send({ reason: " Guest request " });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: "CANCELLED", cancel_reason: "Guest request" });
    expect(res.body.data.cancelled_at).toEqual(expect.any(String));

    const again = await http()
      .post(`/api/bookings/${first.id}/cancel`)
      .set(auth("orgadmin"))
      .send({});
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("CONFLICT");

    const edit = await http().patch(`/api/bookings/${first.id}`).set(auth("orgadmin")).send({});
    expect(edit.status).toBe(409);

    const replacement = await create({
      propertyId: propA,
      guestName: "Replacement",
      checkIn: "2031-03-05",
      checkOut: "2031-03-08",
      totalAmount: 800,
    });
    expect(replacement.status).toBe(201);

    await waitUntil(
      async () =>
        (await prisma.auditLog.count({
          where: { action: "booking.cancel", entityId: first.id },
        })) >= 1,
    );
  });

  it("calendar returns CONFIRMED bookings and listing blocks overlapping the range", async () => {
    const res = await http()
      .get("/api/bookings/calendar?from=2031-03-01&to=2031-03-31")
      .set(auth("orgadmin"));
    expect(res.status).toBe(200);
    const { bookings, blocks } = res.body.data as {
      bookings: BookingBody[];
      blocks: Array<Record<string, unknown>>;
    };
    expect(bookings.every((b) => b.status === "CONFIRMED")).toBe(true);
    expect(bookings.map((b) => b.id)).not.toContain(first.id);
    expect(bookings).toHaveLength(3);
    expect(blocks).toEqual([
      {
        id: expect.any(String),
        listing_id: listingA,
        listing_title: "Listing A",
        property_id: propA,
        start_date: "2031-03-20",
        end_date: "2031-03-21",
        reason: "Maintenance",
      },
    ]);

    const owner2 = await http()
      .get("/api/bookings/calendar?from=2031-03-01&to=2031-03-31")
      .set(auth("owner2"));
    expect(owner2.body.data.bookings).toHaveLength(1);
    expect(owner2.body.data.blocks).toEqual([]);

    const blockOnly = await http()
      .get(`/api/bookings/calendar?from=2031-03-21&to=2031-03-25&propertyId=${propA}`)
      .set(auth("orgadmin"));
    expect(blockOnly.body.data.bookings).toEqual([]);
    expect(blockOnly.body.data.blocks).toHaveLength(1);
  });

  it("calendar validates from / to", async () => {
    const missing = await http().get("/api/bookings/calendar?to=2031-03-31").set(auth("orgadmin"));
    expect(missing.status).toBe(400);
    const tooLong = await http()
      .get("/api/bookings/calendar?from=2030-01-01&to=2031-03-31")
      .set(auth("orgadmin"));
    expect(tooLong.status).toBe(400);
    expect(tooLong.body.code).toBe("VALIDATION_ERROR");
    const reversed = await http()
      .get("/api/bookings/calendar?from=2031-03-31&to=2031-03-01")
      .set(auth("orgadmin"));
    expect(reversed.status).toBe(400);
  });

  it("requires ?organizationId= for SYSTEM_ADMINISTRATOR", async () => {
    const without = await http().get("/api/bookings").set(auth("sysadmin"));
    expect(without.status).toBe(400);
    const withOrg = await http().get(`/api/bookings?organizationId=${orgId}`).set(auth("sysadmin"));
    expect(withOrg.status).toBe(200);
    expect(withOrg.body.meta.total).toBe(4);
    const created = await http()
      .post(`/api/bookings?organizationId=${orgId}`)
      .set(auth("sysadmin"))
      .send({
        propertyId: propB,
        guestName: "By sysadmin",
        checkIn: "2031-06-01",
        checkOut: "2031-06-03",
        totalAmount: 10,
      });
    expect(created.status).toBe(201);
    expect(created.body.data.organization_id).toBe(orgId);
  });
});
