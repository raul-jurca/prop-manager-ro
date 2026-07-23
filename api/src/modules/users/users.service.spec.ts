import { NotFoundException } from "@nestjs/common";
import { AccessTokenPayload } from "../auth/auth.types";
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
    updateRole: jest.fn(),
  } as unknown as jest.Mocked<UsersRepository>;
}

function makeCryptoMock() {
  return { hashPassword: jest.fn(), comparePassword: jest.fn(), hashToken: jest.fn(), compareToken: jest.fn() };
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
    makeCryptoMock() as never,
    makeMailMock() as never,
    makeRealtimeMock() as never,
    makeConfigMock() as never,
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
