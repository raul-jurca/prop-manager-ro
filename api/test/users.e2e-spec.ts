import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma/prisma.service";
import { TokenService } from "../src/modules/auth/token.service";
import { MailService } from "../src/mail/mail.service";

describe("Users (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let tokens: TokenService;

  let orgA: { id: string };
  let orgB: { id: string };
  let orgAdminOrgAToken: string;
  let orgAdminOrgBToken: string;
  let sysadminToken: string;
  let agentInOrgAId: string;
  let inviteeId: string;

  async function mintToken(user: {
    id: string;
    email: string;
    role: string;
    organization_id: string | null;
  }): Promise<string> {
    const session = await prisma.userSession.create({
      data: {
        user_id: user.id,
        organization_id: user.organization_id,
        deviceType: "desktop",
        browser: "Chrome",
        os: "Linux",
        ipAddress: "127.0.0.1",
        location: "Unknown",
      },
    });
    const session_ = await tokens.signAccess({
      sub: user.id,
      email: user.email,
      role: user.role as never,
      organization_id: user.organization_id,
      sid: session.id,
    });
    return session_.token;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api");
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    tokens = app.get(TokenService);

    orgA = await prisma.organization.create({
      data: {
        name: "E2E Users Org A",
        cui: `RO-E2E-USERS-A-${Date.now()}`,
        legalForm: "SRL",
        registrationNumber: "J1",
        address: "Str. Test 1",
        city: "Bucuresti",
        county: "B",
        contactEmail: "a@orga.ro",
        contactPhone: "0700000000",
        website: "https://orga.ro",
        subdomain: `e2e-users-a-${Date.now()}`,
        maxUsers: 2,
        currentUserCount: 1,
        billingEmail: "billing@orga.ro",
        renewalDate: new Date("2027-01-01"),
      },
    });
    orgB = await prisma.organization.create({
      data: {
        name: "E2E Users Org B",
        cui: `RO-E2E-USERS-B-${Date.now()}`,
        legalForm: "SRL",
        registrationNumber: "J2",
        address: "Str. Test 2",
        city: "Cluj",
        county: "CJ",
        contactEmail: "b@orgb.ro",
        contactPhone: "0700000001",
        website: "https://orgb.ro",
        subdomain: `e2e-users-b-${Date.now()}`,
        maxUsers: 10,
        currentUserCount: 0,
        billingEmail: "billing@orgb.ro",
        renewalDate: new Date("2027-01-01"),
      },
    });

    const orgAdminA = await prisma.user.create({
      data: {
        email: `orgadmin-a-${Date.now()}@e2e.ro`,
        passwordHash: "x",
        firstName: "Org",
        lastName: "AdminA",
        avatarInitials: "OA",
        role: "ORG_ADMIN",
        status: "ACTIVE",
        organization_id: orgA.id,
      },
    });
    const orgAdminB = await prisma.user.create({
      data: {
        email: `orgadmin-b-${Date.now()}@e2e.ro`,
        passwordHash: "x",
        firstName: "Org",
        lastName: "AdminB",
        avatarInitials: "OB",
        role: "ORG_ADMIN",
        status: "ACTIVE",
        organization_id: orgB.id,
      },
    });
    const sysadmin = await prisma.user.create({
      data: {
        email: `sysadmin-${Date.now()}@e2e.ro`,
        passwordHash: "x",
        firstName: "Sys",
        lastName: "Admin",
        avatarInitials: "SA",
        role: "SYSTEM_ADMINISTRATOR",
        status: "ACTIVE",
        organization_id: null,
      },
    });
    const agentInOrgA = await prisma.user.create({
      data: {
        email: `agent-a-${Date.now()}@e2e.ro`,
        passwordHash: "x",
        firstName: "Agent",
        lastName: "A",
        avatarInitials: "AA",
        role: "AGENT",
        status: "ACTIVE",
        organization_id: orgA.id,
      },
    });
    agentInOrgAId = agentInOrgA.id;

    orgAdminOrgAToken = await mintToken({
      id: orgAdminA.id,
      email: orgAdminA.email,
      role: orgAdminA.role,
      organization_id: orgA.id,
    });
    orgAdminOrgBToken = await mintToken({
      id: orgAdminB.id,
      email: orgAdminB.email,
      role: orgAdminB.role,
      organization_id: orgB.id,
    });
    sysadminToken = await mintToken({
      id: sysadmin.id,
      email: sysadmin.email,
      role: sysadmin.role,
      organization_id: null,
    });
  });

  afterAll(async () => {
    await prisma.passwordResetToken.deleteMany({
      where: { user: { organization_id: { in: [orgA.id, orgB.id] } } },
    });
    await prisma.userSession.deleteMany({ where: { organization_id: { in: [orgA.id, orgB.id] } } });
    await prisma.user.deleteMany({ where: { organization_id: { in: [orgA.id, orgB.id] } } });
    await prisma.organization.deleteMany({ where: { id: { in: [orgA.id, orgB.id] } } });
    await app.close();
  });

  it("scopes GET /api/users to the caller's own org for an ORG_ADMIN, and never leaks passwordHash", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/users")
      .set("Authorization", `Bearer ${orgAdminOrgAToken}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.every((u: { organization_id: string }) => u.organization_id === orgA.id)).toBe(
      true,
    );
    expect(res.body.every((u: Record<string, unknown>) => !("passwordHash" in u))).toBe(true);
  });

  it("lets SYSTEM_ADMINISTRATOR scope to any org via ?organizationId=", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/users?organizationId=${orgB.id}`)
      .set("Authorization", `Bearer ${sysadminToken}`);
    expect(res.status).toBe(200);
    expect(res.body.every((u: { organization_id: string }) => u.organization_id === orgB.id)).toBe(
      true,
    );
  });

  it("rejects an ORG_ADMIN inviting into another organization with 403 FORBIDDEN", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/users/invite")
      .set("Authorization", `Bearer ${orgAdminOrgAToken}`)
      .send({
        name: "Cross Org",
        email: `cross-${Date.now()}@e2e.ro`,
        role: "AGENT",
        organization_id: orgB.id,
      });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("FORBIDDEN");
  });

  it("invites a new user into the caller's own org (org has 1 of 2 seats used)", async () => {
    const email = `invitee-${Date.now()}@e2e.ro`;
    const res = await request(app.getHttpServer())
      .post("/api/users/invite")
      .set("Authorization", `Bearer ${orgAdminOrgAToken}`)
      .send({ name: "New Invitee", email, role: "AGENT", organization_id: orgA.id });
    expect(res.status).toBe(201);
    expect(res.body.email).toBe(email);
    expect(res.body.status).toBe("INVITED");
    expect(res.body).not.toHaveProperty("passwordHash");
    inviteeId = res.body.id as string;

    const org = await prisma.organization.findUnique({ where: { id: orgA.id } });
    expect(org?.currentUserCount).toBe(2);
  });

  it("rejects a further invite once the org is at its user limit", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/users/invite")
      .set("Authorization", `Bearer ${orgAdminOrgAToken}`)
      .send({
        name: "One Too Many",
        email: `overflow-${Date.now()}@e2e.ro`,
        role: "AGENT",
        organization_id: orgA.id,
      });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("USER_LIMIT_REACHED");
    expect(res.body.maxUsers).toBe(2);
    expect(res.body.currentCount).toBe(2);
  });

  it("rejects an ORG_ADMIN granting the System Administrator role", async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/users/${agentInOrgAId}/role`)
      .set("Authorization", `Bearer ${orgAdminOrgAToken}`)
      .send({ role: "SYSTEM_ADMINISTRATOR" });
    expect(res.status).toBe(403);
  });

  it("updates a same-org user's role", async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/users/${agentInOrgAId}/role`)
      .set("Authorization", `Bearer ${orgAdminOrgAToken}`)
      .send({ role: "PUBLISHING_MANAGER" });
    expect(res.status).toBe(200);
    expect(res.body.role).toBe("PUBLISHING_MANAGER");
  });

  it("returns 404 (not 403) when an ORG_ADMIN from org B targets a user in org A", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/users/${agentInOrgAId}`)
      .set("Authorization", `Bearer ${orgAdminOrgBToken}`);
    expect(res.status).toBe(404);
  });

  it("toggles a user ACTIVE -> INACTIVE and decrements currentUserCount, then back", async () => {
    const off = await request(app.getHttpServer())
      .post(`/api/users/${agentInOrgAId}/toggle-status`)
      .set("Authorization", `Bearer ${orgAdminOrgAToken}`);
    expect(off.status).toBe(200);
    expect(off.body.status).toBe("INACTIVE");
    expect(
      (await prisma.organization.findUnique({ where: { id: orgA.id } }))?.currentUserCount,
    ).toBe(1);

    const on = await request(app.getHttpServer())
      .post(`/api/users/${agentInOrgAId}/toggle-status`)
      .set("Authorization", `Bearer ${orgAdminOrgAToken}`);
    expect(on.status).toBe(200);
    expect(on.body.status).toBe("ACTIVE");
    expect(
      (await prisma.organization.findUnique({ where: { id: orgA.id } }))?.currentUserCount,
    ).toBe(2);
  });

  it("removes a user (soft delete) and decrements currentUserCount", async () => {
    const res = await request(app.getHttpServer())
      .delete(`/api/users/${agentInOrgAId}`)
      .set("Authorization", `Bearer ${orgAdminOrgAToken}`);
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("REMOVED");
    expect(
      (await prisma.organization.findUnique({ where: { id: orgA.id } }))?.currentUserCount,
    ).toBe(1);

    const again = await request(app.getHttpServer())
      .delete(`/api/users/${agentInOrgAId}`)
      .set("Authorization", `Bearer ${orgAdminOrgAToken}`);
    expect(again.status).toBe(409);
  });

  const orgACount = async (): Promise<number | undefined> =>
    (await prisma.organization.findUnique({ where: { id: orgA.id } }))?.currentUserCount;

  it("PATCH /api/users/:id edits name (split + initials), phone and MFA method", async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/users/${inviteeId}`)
      .set("Authorization", `Bearer ${orgAdminOrgAToken}`)
      .send({ name: "  Maria Elena Ionescu ", phone: "+40711111111", mfaMethod: "phone" });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: inviteeId,
      name: "Maria Elena Ionescu",
      firstName: "Maria",
      lastName: "Elena Ionescu",
      avatar_initials: "ME",
      phone: "+40711111111",
      mfaMethod: "phone",
      status: "INVITED",
    });

    const cleared = await request(app.getHttpServer())
      .patch(`/api/users/${inviteeId}`)
      .set("Authorization", `Bearer ${orgAdminOrgAToken}`)
      .send({ phone: null, mfaMethod: "email" });
    expect(cleared.status).toBe(200);
    expect(cleared.body.phone).toBeNull();
    expect(cleared.body.mfaMethod).toBe("email");
    expect(cleared.body.name).toBe("Maria Elena Ionescu");
  });

  it("PATCH /api/users/:id rejects a blank name or a non-editable field with 400", async () => {
    const blank = await request(app.getHttpServer())
      .patch(`/api/users/${inviteeId}`)
      .set("Authorization", `Bearer ${orgAdminOrgAToken}`)
      .send({ name: "   " });
    expect(blank.status).toBe(400);

    const email = await request(app.getHttpServer())
      .patch(`/api/users/${inviteeId}`)
      .set("Authorization", `Bearer ${orgAdminOrgAToken}`)
      .send({ email: "other@e2e.ro" });
    expect(email.status).toBe(400);
  });

  it("PATCH /api/users/:id rejects MFA by phone for a user without a phone (400)", async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/users/${inviteeId}`)
      .set("Authorization", `Bearer ${orgAdminOrgAToken}`)
      .send({ mfaMethod: "phone" });
    expect(res.status).toBe(400);
  });

  it("PATCH /api/users/:id is 404 for an ORG_ADMIN of another org", async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/users/${inviteeId}`)
      .set("Authorization", `Bearer ${orgAdminOrgBToken}`)
      .send({ name: "Hijack" });
    expect(res.status).toBe(404);
  });

  it("resends an invitation to an INVITED user, replacing the unused token", async () => {
    const before = await prisma.passwordResetToken.findMany({
      where: { user_id: inviteeId, usedAt: null },
    });
    expect(before).toHaveLength(1);

    const sendInvite = jest.spyOn(app.get(MailService), "sendInvite");

    const res = await request(app.getHttpServer())
      .post(`/api/users/${inviteeId}/resend-invite`)
      .set("Authorization", `Bearer ${orgAdminOrgAToken}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true });
    expect(sendInvite).toHaveBeenCalledTimes(1);
    const { inviteUrl } = sendInvite.mock.calls[0][1];
    sendInvite.mockRestore();

    const after = await prisma.passwordResetToken.findMany({
      where: { user_id: inviteeId, usedAt: null },
    });
    expect(after).toHaveLength(1);
    expect(after[0].id).not.toBe(before[0].id);
    expect(after[0].tokenHash).not.toBe(before[0].tokenHash);
    expect(after[0].expiresAt.getTime()).toBeGreaterThan(Date.now() + 6 * 24 * 60 * 60 * 1000);

    // The emailed link is redeemable by the public confirm endpoint.
    const token = new URL(inviteUrl).searchParams.get("token");
    const confirm = await request(app.getHttpServer())
      .post("/api/auth/reset-password/confirm")
      .send({ token, newPassword: "Invited-Passw0rd!" });
    expect(confirm.status).toBe(204);
  });

  it("rejects resend-invite for a user who is not INVITED with 409", async () => {
    const res = await request(app.getHttpServer())
      .post(`/api/users/${agentInOrgAId}/resend-invite`)
      .set("Authorization", `Bearer ${orgAdminOrgAToken}`);
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("CONFLICT");
  });

  it("removing an INACTIVE user leaves currentUserCount unchanged; restore increments it", async () => {
    const extra = await prisma.user.create({
      data: {
        email: `extra-a-${Date.now()}@e2e.ro`,
        passwordHash: "x",
        firstName: "Extra",
        lastName: "A",
        avatarInitials: "EA",
        role: "AGENT",
        status: "ACTIVE",
        organization_id: orgA.id,
      },
    });
    await prisma.organization.update({
      where: { id: orgA.id },
      data: { currentUserCount: 1 },
    });

    const off = await request(app.getHttpServer())
      .post(`/api/users/${extra.id}/toggle-status`)
      .set("Authorization", `Bearer ${orgAdminOrgAToken}`);
    expect(off.status).toBe(200);
    expect(await orgACount()).toBe(0);

    const removed = await request(app.getHttpServer())
      .delete(`/api/users/${extra.id}`)
      .set("Authorization", `Bearer ${orgAdminOrgAToken}`);
    expect(removed.status).toBe(200);
    expect(removed.body.status).toBe("REMOVED");
    expect(await orgACount()).toBe(0);

    const restored = await request(app.getHttpServer())
      .post(`/api/users/${extra.id}/restore`)
      .set("Authorization", `Bearer ${orgAdminOrgAToken}`);
    expect(restored.status).toBe(200);
    expect(restored.body.status).toBe("ACTIVE");
    expect(await orgACount()).toBe(1);

    const again = await request(app.getHttpServer())
      .post(`/api/users/${extra.id}/restore`)
      .set("Authorization", `Bearer ${orgAdminOrgAToken}`);
    expect(again.status).toBe(409);
  });

  it("restore is 403 USER_LIMIT_REACHED when the org is full and leaves the user REMOVED", async () => {
    await prisma.organization.update({
      where: { id: orgA.id },
      data: { currentUserCount: 2 },
    });

    const res = await request(app.getHttpServer())
      .post(`/api/users/${agentInOrgAId}/restore`)
      .set("Authorization", `Bearer ${orgAdminOrgAToken}`);
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ code: "USER_LIMIT_REACHED", maxUsers: 2, currentCount: 2 });

    const user = await prisma.user.findUnique({ where: { id: agentInOrgAId } });
    expect(user?.status).toBe("REMOVED");
    expect(await orgACount()).toBe(2);
  });
});
