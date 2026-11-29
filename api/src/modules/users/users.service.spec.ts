import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { AccessTokenPayload } from "../auth/auth.types";
import { InviteUserDto } from "./dto/invite-user.dto";
import { UsersRepository } from "./users.repository";
import { UsersService } from "./users.service";

function makeRepoMock() {
  return {
    findMany: jest.fn(),
    findById: jest.fn(),
    findByEmail: jest.fn(),
    createWithLimitCheck: jest.fn(),
    toggleStatus: jest.fn(),
    remove: jest.fn(),
    restore: jest.fn(),
    updateRole: jest.fn(),
    updateProfile: jest.fn(),
    replaceInviteToken: jest.fn(),
    findOrganizationName: jest.fn(),
  } as unknown as jest.Mocked<UsersRepository>;
}

function makeCryptoMock() {
  return {
    hashPassword: jest.fn(),
    comparePassword: jest.fn(),
    hashToken: jest.fn(),
    compareToken: jest.fn(),
  };
}
function makeMailMock() {
  return { sendInvite: jest.fn(), sendPasswordReset: jest.fn(), sendListingReturned: jest.fn() };
}
function makeRealtimeMock() {
  return { emitUserCountChanged: jest.fn(), emitToUser: jest.fn(), emitToOrg: jest.fn() };
}
function makeConfigMock(frontendUrl = "http://localhost:8080") {
  return { getOrThrow: jest.fn().mockReturnValue(frontendUrl), get: jest.fn() };
}

const SIGNED_EXPIRES_AT = new Date("2026-12-06T12:00:00.000Z");
function makeTokensMock() {
  return {
    signPasswordReset: jest
      .fn()
      .mockResolvedValue({ token: "signed-reset-jwt", expiresAt: SIGNED_EXPIRES_AT }),
  };
}

function sysadmin(): AccessTokenPayload {
  return {
    sub: "sysadmin1",
    email: "sysadmin@platform.internal",
    role: "SYSTEM_ADMINISTRATOR",
    organization_id: null,
    sid: "s1",
    type: "access",
    iat: 0,
    exp: 0,
  };
}
function orgAdmin(orgId: string): AccessTokenPayload {
  return {
    sub: "orgadmin1",
    email: "admin@org.ro",
    role: "ORG_ADMIN",
    organization_id: orgId,
    sid: "s2",
    type: "access",
    iat: 0,
    exp: 0,
  };
}

function makeService(repo: jest.Mocked<UsersRepository>) {
  return new UsersService(
    repo,
    makeCryptoMock(),
    makeMailMock() as never,
    makeRealtimeMock() as never,
    makeConfigMock() as never,
    makeTokensMock() as never,
  );
}

describe("UsersService.list", () => {
  it("returns every org's users for SYSTEM_ADMINISTRATOR with no organizationId filter", async () => {
    const repo = makeRepoMock();
    repo.findMany.mockResolvedValue([]);
    const service = makeService(repo);

    await service.list(sysadmin(), undefined);

    expect(repo.findMany).toHaveBeenCalledWith({});
  });

  it("scopes SYSTEM_ADMINISTRATOR to the requested org when organizationId is given", async () => {
    const repo = makeRepoMock();
    repo.findMany.mockResolvedValue([]);
    const service = makeService(repo);

    await service.list(sysadmin(), "org_9");

    expect(repo.findMany).toHaveBeenCalledWith({ organization_id: "org_9" });
  });

  it("always confines ORG_ADMIN to their own org, ignoring any query organizationId", async () => {
    const repo = makeRepoMock();
    repo.findMany.mockResolvedValue([]);
    const service = makeService(repo);

    await service.list(orgAdmin("org_1"), "org_9");

    expect(repo.findMany).toHaveBeenCalledWith({ organization_id: "org_1" });
  });
});

describe("UsersService.getById", () => {
  it("throws 404 when the user does not exist", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(null);
    const service = makeService(repo);

    await expect(service.getById(orgAdmin("org_1"), "missing")).rejects.toThrow(NotFoundException);
  });

  it("throws 404 (not 403) when an ORG_ADMIN requests a user from another org", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue({ id: "u1", organization_id: "org_2" } as never);
    const service = makeService(repo);

    await expect(service.getById(orgAdmin("org_1"), "u1")).rejects.toThrow(NotFoundException);
  });

  it("allows SYSTEM_ADMINISTRATOR to fetch a user in any org", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue({
      id: "u1",
      organization_id: "org_2",
      firstName: "A",
      lastName: "B",
      email: "a@b.ro",
      role: "AGENT",
      avatarInitials: "AB",
      status: "ACTIVE",
      mfaMethod: "email",
      phone: null,
      avatarUrl: null,
      lastLoginAt: null,
      lastActivityAt: null,
      created_at: new Date(),
      updated_at: new Date(),
    } as never);
    const service = makeService(repo);

    const result = await service.getById(sysadmin(), "u1");

    expect(result.id).toBe("u1");
  });
});

describe("UsersService.invite", () => {
  const dto: InviteUserDto = {
    name: "New Agent",
    email: "new@agent.ro",
    role: "AGENT",
    organization_id: "org_1",
  };

  it("rejects an ORG_ADMIN inviting into another organization", async () => {
    const repo = makeRepoMock();
    const service = makeService(repo);

    await expect(service.invite(orgAdmin("org_2"), dto)).rejects.toThrow(ForbiddenException);
    expect(repo.createWithLimitCheck).not.toHaveBeenCalled();
  });

  it("rejects an ORG_ADMIN inviting a SYSTEM_ADMINISTRATOR", async () => {
    const repo = makeRepoMock();
    const service = makeService(repo);

    await expect(
      service.invite(orgAdmin("org_1"), { ...dto, role: "SYSTEM_ADMINISTRATOR" }),
    ).rejects.toThrow(ForbiddenException);
    expect(repo.createWithLimitCheck).not.toHaveBeenCalled();
  });

  it("rejects a duplicate email with 409 CONFLICT", async () => {
    const repo = makeRepoMock();
    repo.findByEmail.mockResolvedValue({ id: "existing" } as never);
    const service = makeService(repo);

    await expect(service.invite(orgAdmin("org_1"), dto)).rejects.toThrow(ConflictException);
    expect(repo.createWithLimitCheck).not.toHaveBeenCalled();
  });

  it("creates the user, emits org:user-count-changed, and sends the invite email", async () => {
    const repo = makeRepoMock();
    repo.findByEmail.mockResolvedValue(null);
    repo.createWithLimitCheck.mockResolvedValue({
      user: {
        id: "user_new",
        email: dto.email,
        firstName: "New",
        lastName: "Agent",
        avatarInitials: "NA",
        role: "AGENT",
        status: "INVITED",
        organization_id: "org_1",
        phone: null,
        avatarUrl: null,
        mfaMethod: "email",
        lastLoginAt: null,
        lastActivityAt: null,
        created_at: new Date(),
        updated_at: new Date(),
      } as never,
      organization: { name: "Acme SRL", maxUsers: 5, currentUserCount: 3 },
    });
    const crypto = makeCryptoMock();
    crypto.hashPassword.mockResolvedValue("hashed-password");
    crypto.hashToken.mockResolvedValue("hashed-token");
    const mail = makeMailMock();
    const realtime = makeRealtimeMock();
    const tokens = makeTokensMock();
    const service = new UsersService(
      repo,
      crypto,
      mail as never,
      realtime as never,
      makeConfigMock("http://localhost:8080") as never,
      tokens as never,
    );

    const result = await service.invite(orgAdmin("org_1"), dto);
    expect(tokens.signPasswordReset).toHaveBeenCalledWith(
      { sub: expect.any(String) as string, jti: expect.any(String) as string },
      "7d",
    );
    const [[signInput]] = tokens.signPasswordReset.mock.calls as [[{ sub: string; jti: string }]];

    expect(repo.createWithLimitCheck).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: "org_1",
        email: dto.email,
        firstName: "New",
        lastName: "Agent",
        avatarInitials: "NA",
        role: "AGENT",
        passwordHash: "hashed-password",
        inviteToken: {
          id: expect.any(String) as string,
          tokenHash: "hashed-token",
          expiresAt: SIGNED_EXPIRES_AT,
        },
      }),
    );
    const { userId, inviteToken } = repo.createWithLimitCheck.mock.calls[0][0];
    // The token's sub is the created user's id and its jti is the stored row id.
    expect(signInput).toEqual({ sub: userId, jti: inviteToken.id });
    expect(crypto.hashToken).toHaveBeenCalledWith("signed-reset-jwt");
    expect(realtime.emitUserCountChanged).toHaveBeenCalledWith("org_1", {
      organizationId: "org_1",
      currentUserCount: 3,
      maxUsers: 5,
    });
    expect(mail.sendInvite).toHaveBeenCalledWith(
      dto.email,
      expect.objectContaining({ organizationName: "Acme SRL" }),
    );
    expect((mail.sendInvite.mock.calls[0][1] as { inviteUrl: string }).inviteUrl).toBe(
      "http://localhost:8080/reset-password?token=signed-reset-jwt",
    );
    expect(result.id).toBe("user_new");
  });

  it("propagates USER_LIMIT_REACHED from the repository without sending mail or emitting", async () => {
    const repo = makeRepoMock();
    repo.findByEmail.mockResolvedValue(null);
    repo.createWithLimitCheck.mockRejectedValue(
      new ForbiddenException({
        statusCode: 403,
        code: "USER_LIMIT_REACHED",
        message: "Organization has reached its user limit.",
        maxUsers: 5,
        currentCount: 5,
      }),
    );
    const mail = makeMailMock();
    const realtime = makeRealtimeMock();
    const service = new UsersService(
      repo,
      makeCryptoMock(),
      mail as never,
      realtime as never,
      makeConfigMock() as never,
      makeTokensMock() as never,
    );

    await expect(service.invite(orgAdmin("org_1"), dto)).rejects.toThrow(ForbiddenException);
    expect(mail.sendInvite).not.toHaveBeenCalled();
    expect(realtime.emitUserCountChanged).not.toHaveBeenCalled();
  });
});

describe("UsersService.updateRole", () => {
  it("throws 404 when the target user does not exist", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(null);
    const service = makeService(repo);

    await expect(
      service.updateRole(orgAdmin("org_1"), "missing", { role: "AGENT" }),
    ).rejects.toThrow(NotFoundException);
  });

  it("throws 404 (not 403) when an ORG_ADMIN targets a user in another org", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue({ id: "u1", organization_id: "org_2" } as never);
    const service = makeService(repo);

    await expect(service.updateRole(orgAdmin("org_1"), "u1", { role: "AGENT" })).rejects.toThrow(
      NotFoundException,
    );
    expect(repo.updateRole).not.toHaveBeenCalled();
  });

  it("rejects an ORG_ADMIN granting SYSTEM_ADMINISTRATOR", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue({ id: "u1", organization_id: "org_1" } as never);
    const service = makeService(repo);

    await expect(
      service.updateRole(orgAdmin("org_1"), "u1", {
        role: "SYSTEM_ADMINISTRATOR",
      }),
    ).rejects.toThrow(ForbiddenException);
    expect(repo.updateRole).not.toHaveBeenCalled();
  });

  it("updates the role for a same-org target", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue({
      id: "u1",
      organization_id: "org_1",
      firstName: "A",
      lastName: "B",
      email: "a@b.ro",
      role: "AGENT",
      avatarInitials: "AB",
      status: "ACTIVE",
      mfaMethod: "email",
      phone: null,
      avatarUrl: null,
      lastLoginAt: null,
      lastActivityAt: null,
      created_at: new Date(),
      updated_at: new Date(),
    } as never);
    repo.updateRole.mockResolvedValue({
      id: "u1",
      organization_id: "org_1",
      firstName: "A",
      lastName: "B",
      email: "a@b.ro",
      role: "PUBLISHING_MANAGER",
      avatarInitials: "AB",
      status: "ACTIVE",
      mfaMethod: "email",
      phone: null,
      avatarUrl: null,
      lastLoginAt: null,
      lastActivityAt: null,
      created_at: new Date(),
      updated_at: new Date(),
    } as never);
    const service = makeService(repo);

    const result = await service.updateRole(orgAdmin("org_1"), "u1", {
      role: "PUBLISHING_MANAGER",
    });

    expect(repo.updateRole).toHaveBeenCalledWith("u1", "PUBLISHING_MANAGER");
    expect(result.role).toBe("PUBLISHING_MANAGER");
  });
});

function makeUserRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "u1",
    organization_id: "org_1",
    firstName: "A",
    lastName: "B",
    email: "a@b.ro",
    role: "AGENT",
    avatarInitials: "AB",
    status: "ACTIVE",
    mfaMethod: "email",
    phone: null,
    avatarUrl: null,
    lastLoginAt: null,
    lastActivityAt: null,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  };
}

describe("UsersService.toggleStatus", () => {
  it("throws 404 for a missing or cross-tenant target", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(makeUserRow({ organization_id: "org_2" }) as never);
    const service = makeService(repo);

    await expect(service.toggleStatus(orgAdmin("org_1"), "u1")).rejects.toThrow(NotFoundException);
  });

  it("throws 409 CONFLICT for an INVITED target", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(makeUserRow({ status: "INVITED" }) as never);
    const service = makeService(repo);

    await expect(service.toggleStatus(orgAdmin("org_1"), "u1")).rejects.toThrow(ConflictException);
    expect(repo.toggleStatus).not.toHaveBeenCalled();
  });

  it("throws 409 CONFLICT for a REMOVED target", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(makeUserRow({ status: "REMOVED" }) as never);
    const service = makeService(repo);

    await expect(service.toggleStatus(orgAdmin("org_1"), "u1")).rejects.toThrow(ConflictException);
  });

  it("deactivates an ACTIVE target and emits org:user-count-changed", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(makeUserRow({ status: "ACTIVE" }) as never);
    repo.toggleStatus.mockResolvedValue({
      user: makeUserRow({ status: "INACTIVE" }) as never,
      organization: { maxUsers: 5, currentUserCount: 2 },
    });
    const realtime = makeRealtimeMock();
    const service = new UsersService(
      repo,
      makeCryptoMock(),
      makeMailMock() as never,
      realtime as never,
      makeConfigMock() as never,
      makeTokensMock() as never,
    );

    const result = await service.toggleStatus(orgAdmin("org_1"), "u1");

    expect(repo.toggleStatus).toHaveBeenCalledWith("u1", "org_1", false);
    expect(realtime.emitUserCountChanged).toHaveBeenCalledWith("org_1", {
      organizationId: "org_1",
      currentUserCount: 2,
      maxUsers: 5,
    });
    expect(result.status).toBe("INACTIVE");
  });

  it("reactivates an INACTIVE target", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(makeUserRow({ status: "INACTIVE" }) as never);
    repo.toggleStatus.mockResolvedValue({
      user: makeUserRow({ status: "ACTIVE" }) as never,
      organization: { maxUsers: 5, currentUserCount: 3 },
    });
    const service = makeService(repo);

    const result = await service.toggleStatus(orgAdmin("org_1"), "u1");

    expect(repo.toggleStatus).toHaveBeenCalledWith("u1", "org_1", true);
    expect(result.status).toBe("ACTIVE");
  });

  it("does not emit when the target has no organization (platform-level user)", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(
      makeUserRow({ organization_id: null, status: "ACTIVE" }) as never,
    );
    repo.toggleStatus.mockResolvedValue({
      user: makeUserRow({ organization_id: null, status: "INACTIVE" }) as never,
      organization: null,
    });
    const realtime = makeRealtimeMock();
    const service = new UsersService(
      repo,
      makeCryptoMock(),
      makeMailMock() as never,
      realtime as never,
      makeConfigMock() as never,
      makeTokensMock() as never,
    );

    await service.toggleStatus(sysadmin(), "u1");

    expect(realtime.emitUserCountChanged).not.toHaveBeenCalled();
  });
});

describe("UsersService.remove", () => {
  it("throws 404 for a missing or cross-tenant target", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(makeUserRow({ organization_id: "org_2" }) as never);
    const service = makeService(repo);

    await expect(service.remove(orgAdmin("org_1"), "u1")).rejects.toThrow(NotFoundException);
  });

  it("throws 409 CONFLICT when the target is already REMOVED", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(makeUserRow({ status: "REMOVED" }) as never);
    const service = makeService(repo);

    await expect(service.remove(orgAdmin("org_1"), "u1")).rejects.toThrow(ConflictException);
    expect(repo.remove).not.toHaveBeenCalled();
  });

  it("removes the user and emits org:user-count-changed", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(makeUserRow({ status: "ACTIVE" }) as never);
    repo.remove.mockResolvedValue({
      user: makeUserRow({ status: "REMOVED" }) as never,
      organization: { maxUsers: 5, currentUserCount: 1 },
    });
    const realtime = makeRealtimeMock();
    const service = new UsersService(
      repo,
      makeCryptoMock(),
      makeMailMock() as never,
      realtime as never,
      makeConfigMock() as never,
      makeTokensMock() as never,
    );

    const result = await service.remove(orgAdmin("org_1"), "u1");

    expect(repo.remove).toHaveBeenCalledWith("u1", "org_1", "ACTIVE");
    expect(realtime.emitUserCountChanged).toHaveBeenCalledWith("org_1", {
      organizationId: "org_1",
      currentUserCount: 1,
      maxUsers: 5,
    });
    expect(result.status).toBe("REMOVED");
  });
});

describe("UsersService.update", () => {
  it("throws 404 when an ORG_ADMIN targets a user in another org", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(makeUserRow({ organization_id: "org_2" }) as never);
    const service = makeService(repo);

    await expect(service.update(orgAdmin("org_1"), "u1", { name: "X Y" })).rejects.toThrow(
      NotFoundException,
    );
    expect(repo.updateProfile).not.toHaveBeenCalled();
  });

  it("splits the name, recomputes initials and passes phone / mfaMethod through", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(makeUserRow() as never);
    repo.updateProfile.mockResolvedValue(
      makeUserRow({
        firstName: "Maria",
        lastName: "Elena Ionescu",
        avatarInitials: "ME",
        phone: "+40711",
        mfaMethod: "phone",
      }) as never,
    );
    const service = makeService(repo);

    const result = await service.update(orgAdmin("org_1"), "u1", {
      name: "Maria Elena Ionescu",
      phone: "+40711",
      mfaMethod: "phone",
    });

    expect(repo.updateProfile).toHaveBeenCalledWith("u1", {
      firstName: "Maria",
      lastName: "Elena Ionescu",
      avatarInitials: "ME",
      phone: "+40711",
      mfaMethod: "phone",
    });
    expect(result.name).toBe("Maria Elena Ionescu");
    expect(result.mfaMethod).toBe("phone");
  });

  it("only writes the fields that were sent", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(makeUserRow() as never);
    repo.updateProfile.mockResolvedValue(makeUserRow({ phone: "+40700" }) as never);
    const service = makeService(repo);

    await service.update(orgAdmin("org_1"), "u1", { phone: "+40700" });

    expect(repo.updateProfile).toHaveBeenCalledWith("u1", { phone: "+40700" });
  });
});

describe("UsersService.update phone / MFA consistency", () => {
  it("rejects mfaMethod phone for a user without a phone (400)", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(makeUserRow({ phone: null }) as never);
    const service = makeService(repo);

    await expect(service.update(orgAdmin("org_1"), "u1", { mfaMethod: "phone" })).rejects.toThrow(
      BadRequestException,
    );
    expect(repo.updateProfile).not.toHaveBeenCalled();
  });

  it("rejects clearing the phone while MFA stays on phone (400)", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(makeUserRow({ phone: "+40700", mfaMethod: "phone" }) as never);
    const service = makeService(repo);

    await expect(service.update(orgAdmin("org_1"), "u1", { phone: null })).rejects.toThrow(
      BadRequestException,
    );
  });

  it("allows clearing the phone together with switching MFA back to email", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(makeUserRow({ phone: "+40700", mfaMethod: "phone" }) as never);
    repo.updateProfile.mockResolvedValue(makeUserRow() as never);
    const service = makeService(repo);

    await service.update(orgAdmin("org_1"), "u1", { phone: null, mfaMethod: "email" });

    expect(repo.updateProfile).toHaveBeenCalledWith("u1", { phone: null, mfaMethod: "email" });
  });
});

describe("UsersService.resendInvite", () => {
  it("throws 409 CONFLICT for a user who is not INVITED", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(makeUserRow({ status: "ACTIVE" }) as never);
    const mail = makeMailMock();
    const service = new UsersService(
      repo,
      makeCryptoMock(),
      mail as never,
      makeRealtimeMock() as never,
      makeConfigMock() as never,
      makeTokensMock() as never,
    );

    await expect(service.resendInvite(orgAdmin("org_1"), "u1")).rejects.toThrow(ConflictException);
    expect(repo.replaceInviteToken).not.toHaveBeenCalled();
    expect(mail.sendInvite).not.toHaveBeenCalled();
  });

  it("throws 404 for a cross-tenant target", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(
      makeUserRow({ status: "INVITED", organization_id: "org_2" }) as never,
    );
    const service = makeService(repo);

    await expect(service.resendInvite(orgAdmin("org_1"), "u1")).rejects.toThrow(NotFoundException);
  });

  it("replaces the invite token with a fresh 7-day one and re-sends the invite email", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(makeUserRow({ status: "INVITED" }) as never);
    repo.findOrganizationName.mockResolvedValue("Acme SRL");
    const crypto = makeCryptoMock();
    crypto.hashToken.mockResolvedValue("hashed-token");
    const mail = makeMailMock();
    const tokens = makeTokensMock();
    const service = new UsersService(
      repo,
      crypto,
      mail as never,
      makeRealtimeMock() as never,
      makeConfigMock("http://localhost:8080") as never,
      tokens as never,
    );

    const result = await service.resendInvite(orgAdmin("org_1"), "u1");

    expect(result).toEqual({ ok: true });
    expect(tokens.signPasswordReset).toHaveBeenCalledWith(
      { sub: "u1", jti: expect.any(String) as string },
      "7d",
    );
    const [[{ jti }]] = tokens.signPasswordReset.mock.calls as [[{ sub: string; jti: string }]];
    expect(repo.replaceInviteToken).toHaveBeenCalledWith("u1", {
      id: jti,
      tokenHash: "hashed-token",
      expiresAt: SIGNED_EXPIRES_AT,
    });
    expect(mail.sendInvite).toHaveBeenCalledWith(
      "a@b.ro",
      expect.objectContaining({ organizationName: "Acme SRL" }),
    );
    const { inviteUrl } = mail.sendInvite.mock.calls[0][1] as { inviteUrl: string };
    expect(inviteUrl).toBe("http://localhost:8080/reset-password?token=signed-reset-jwt");
  });
});

describe("UsersService.restore", () => {
  it("throws 409 CONFLICT for a user who is not REMOVED", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(makeUserRow({ status: "ACTIVE" }) as never);
    const service = makeService(repo);

    await expect(service.restore(orgAdmin("org_1"), "u1")).rejects.toThrow(ConflictException);
    expect(repo.restore).not.toHaveBeenCalled();
  });

  it("propagates 403 USER_LIMIT_REACHED without emitting", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(makeUserRow({ status: "REMOVED" }) as never);
    repo.restore.mockRejectedValue(
      new ForbiddenException({
        statusCode: 403,
        code: "USER_LIMIT_REACHED",
        message: "Organization has reached its user limit.",
        maxUsers: 5,
        currentCount: 5,
      }),
    );
    const realtime = makeRealtimeMock();
    const service = new UsersService(
      repo,
      makeCryptoMock(),
      makeMailMock() as never,
      realtime as never,
      makeConfigMock() as never,
      makeTokensMock() as never,
    );

    await expect(service.restore(orgAdmin("org_1"), "u1")).rejects.toMatchObject({
      response: { code: "USER_LIMIT_REACHED", maxUsers: 5, currentCount: 5 },
    });
    expect(realtime.emitUserCountChanged).not.toHaveBeenCalled();
  });

  it("restores a REMOVED user to ACTIVE and emits org:user-count-changed", async () => {
    const repo = makeRepoMock();
    repo.findById.mockResolvedValue(makeUserRow({ status: "REMOVED" }) as never);
    repo.restore.mockResolvedValue({
      user: makeUserRow({ status: "ACTIVE" }) as never,
      organization: { maxUsers: 5, currentUserCount: 4 },
    });
    const realtime = makeRealtimeMock();
    const service = new UsersService(
      repo,
      makeCryptoMock(),
      makeMailMock() as never,
      realtime as never,
      makeConfigMock() as never,
      makeTokensMock() as never,
    );

    const result = await service.restore(orgAdmin("org_1"), "u1");

    expect(repo.restore).toHaveBeenCalledWith("u1", "org_1");
    expect(realtime.emitUserCountChanged).toHaveBeenCalledWith("org_1", {
      organizationId: "org_1",
      currentUserCount: 4,
      maxUsers: 5,
    });
    expect(result.status).toBe("ACTIVE");
  });
});
