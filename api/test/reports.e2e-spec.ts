import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { BookingStatus, Role } from "@prisma/client";
import cookieParser from "cookie-parser";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { CryptoService } from "../src/common/services/crypto.service";
import { PrismaService } from "../src/prisma/prisma.service";

const PASSWORD = "Password123!";
const SUFFIX = "e2e-reports";
const email = (local: string): string => `${local}@${SUFFIX}.ro`;
const day = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
const RANGE = "from=2031-05-01&to=2031-05-05";

type Local = "sysadmin" | "orgadmin" | "agent" | "ownerA" | "ownerB";

/**
 * Fixtures (org `e2e-reports`): OWNER A has properties A1 + A2, OWNER B has B1.
 *   A1 05-01 → 05-03  1000 RON
 *   A2 05-02 → 05-04   600 RON
 *   B1 05-03 → 05-05   400 RON
 *   A1 05-04 → 05-05  9999 RON  CANCELLED (must not count anywhere)
 */
describe("Reports (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let orgId: string;
  const userIds = {} as Record<Local, string>;
  const tokens = {} as Record<Local, string>;

  const http = () => request(app.getHttpServer());
  const get = (path: string, who: Local) =>
    http().get(path).set("Authorization", `Bearer ${tokens[who]}`);

  async function login(local: Local): Promise<string> {
    await prisma.userSession.deleteMany({ where: { user_id: userIds[local] } });
    const res = await http()
      .post("/api/auth/login")
      .send({ email: email(local), password: PASSWORD });
    expect(res.status).toBe(200);
    return res.body.token as string;
  }

  async function cleanup(): Promise<void> {
    if (!orgId) return;
    const ids = Object.values(userIds).filter(Boolean);
    await prisma.booking.deleteMany({ where: { organization_id: orgId } });
    await prisma.property.deleteMany({ where: { organization_id: orgId } });
    await prisma.auditLog.deleteMany({
      where: { OR: [{ organization_id: orgId }, { actor_id: { in: ids } }] },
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
    await app.init();

    prisma = app.get(PrismaService);
    const passwordHash = await app.get(CryptoService).hashPassword(PASSWORD);
    const org = await prisma.organization.upsert({
      where: { subdomain: SUFFIX },
      update: {},
      create: {
        name: "Reports E2E SRL",
        cui: `RO${SUFFIX}`,
        legalForm: "SRL",
        registrationNumber: "J40/9991/2026",
        address: "Str. Test 2",
        city: "Timisoara",
        county: "Timis",
        contactEmail: `contact@${SUFFIX}.ro`,
        contactPhone: "+40700000011",
        website: `https://${SUFFIX}.ro`,
        subdomain: SUFFIX,
        billingEmail: `billing@${SUFFIX}.ro`,
        renewalDate: new Date("2027-01-01T00:00:00.000Z"),
        status: "ACTIVE",
        currentUserCount: 4,
      },
    });
    orgId = org.id;
    await cleanup();

    const seeds: Array<{ local: Local; role: Role; org: string | null }> = [
      { local: "sysadmin", role: "SYSTEM_ADMINISTRATOR", org: null },
      { local: "orgadmin", role: "ORG_ADMIN", org: orgId },
      { local: "agent", role: "AGENT", org: orgId },
      { local: "ownerA", role: "OWNER", org: orgId },
      { local: "ownerB", role: "OWNER", org: orgId },
    ];
    for (const seed of seeds) {
      const user = await prisma.user.upsert({
        where: { email: email(seed.local) },
        update: { passwordHash, status: "ACTIVE", role: seed.role, organization_id: seed.org },
        create: {
          email: email(seed.local),
          passwordHash,
          firstName: "Reports",
          lastName: seed.local,
          avatarInitials: "RP",
          role: seed.role,
          status: "ACTIVE",
          organization_id: seed.org,
        },
      });
      userIds[seed.local] = user.id;
    }

    const property = async (owner_id: string, name: string): Promise<string> =>
      (
        await prisma.property.create({
          data: {
            organization_id: orgId,
            owner_id,
            name,
            address: "Str. Test 2",
            city: "Timisoara",
            county: "Timis",
            thumbnailUrl: "",
            propertyType: "Apartament",
          },
        })
      ).id;
    const a1 = await property(userIds.ownerA, "A1");
    const a2 = await property(userIds.ownerA, "A2");
    const b1 = await property(userIds.ownerB, "B1");

    const stays: Array<[string, string, string, number, BookingStatus]> = [
      [a1, "2031-05-01", "2031-05-03", 1000, "CONFIRMED"],
      [a2, "2031-05-02", "2031-05-04", 600, "CONFIRMED"],
      [b1, "2031-05-03", "2031-05-05", 400, "CONFIRMED"],
      [a1, "2031-05-04", "2031-05-05", 9999, "CANCELLED"],
    ];
    await prisma.booking.createMany({
      data: stays.map(([property_id, checkIn, checkOut, totalAmount, status]) => ({
        organization_id: orgId,
        property_id,
        guestName: "Guest",
        checkIn: day(checkIn),
        checkOut: day(checkOut),
        totalAmount,
        status,
        cancelledAt: status === "CANCELLED" ? day("2031-04-01") : null,
      })),
    });

    for (const local of Object.keys(userIds) as Local[]) {
      tokens[local] = await login(local);
    }
  });

  afterAll(async () => {
    if (orgId) {
      await cleanup();
      await prisma.user.deleteMany({ where: { id: { in: Object.values(userIds) } } });
      await prisma.organization.delete({ where: { id: orgId } });
    }
    await app?.close();
  });

  const series = (values: number[]) =>
    values.map((value, i) => ({ date: `2031-05-0${i + 1}`, value }));

  it("ORG_ADMIN revenue: total + zero-filled per-day series on check-in, cancelled excluded", async () => {
    const res = await get(`/api/reports/revenue?${RANGE}`, "orgadmin");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      total: 2000,
      currency: "RON",
      series: series([1000, 600, 400, 0, 0]),
    });
  });

  it("OWNER revenue covers only their own properties", async () => {
    const a = await get(`/api/reports/revenue?${RANGE}`, "ownerA");
    expect(a.body).toEqual({ total: 1600, currency: "RON", series: series([1000, 600, 0, 0, 0]) });
    const b = await get(`/api/reports/revenue?${RANGE}`, "ownerB");
    expect(b.body.total).toBe(400);
  });

  it("occupancy per day and average, cancelled stay not occupying", async () => {
    const admin = await get(`/api/reports/occupancy?${RANGE}`, "orgadmin");
    expect(admin.status).toBe(200);
    // 3 properties: 05-01 A1, 05-02 A1+A2, 05-03 A2+B1, 05-04 B1 (cancelled A1 ignored).
    expect(admin.body).toEqual({ averagePct: 40, series: series([33, 67, 67, 33, 0]) });

    const ownerA = await get(`/api/reports/occupancy?${RANGE}`, "ownerA");
    // 2 properties: 05-01 A1, 05-02 A1+A2, 05-03 A2.
    expect(ownerA.body).toEqual({ averagePct: 40, series: series([50, 100, 50, 0, 0]) });
  });

  it("rejects from > to and a span over 366 days", async () => {
    const reversed = await get("/api/reports/revenue?from=2031-05-05&to=2031-05-01", "orgadmin");
    expect(reversed.status).toBe(400);
    expect(reversed.body.code).toBe("VALIDATION_ERROR");
    const tooLong = await get("/api/reports/occupancy?from=2030-01-01&to=2031-05-01", "orgadmin");
    expect(tooLong.status).toBe(400);
  });

  it("forbids AGENT (403)", async () => {
    expect((await get(`/api/reports/revenue?${RANGE}`, "agent")).status).toBe(403);
    expect((await get(`/api/reports/occupancy?${RANGE}`, "agent")).status).toBe(403);
  });

  it("requires ?organizationId= for SYSTEM_ADMINISTRATOR", async () => {
    expect((await get(`/api/reports/revenue?${RANGE}`, "sysadmin")).status).toBe(400);
    const res = await get(`/api/reports/revenue?${RANGE}&organizationId=${orgId}`, "sysadmin");
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2000);
  });
});
