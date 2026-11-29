import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { AccessTokenPayload } from "../auth/auth.types";
import { AuditService } from "./audit.service";
import { AuditQueryDto } from "./dto/audit-query.dto";

function orgAdmin(organizationId: string): AccessTokenPayload {
  return {
    sub: "admin-1",
    email: "admin@org.ro",
    role: "ORG_ADMIN",
    organization_id: organizationId,
    sid: "s1",
    type: "access",
    iat: 0,
    exp: 0,
  };
}

function sysAdmin(): AccessTokenPayload {
  return {
    sub: "root-1",
    email: "root@sys.ro",
    role: "SYSTEM_ADMINISTRATOR",
    organization_id: null,
    sid: "s2",
    type: "access",
    iat: 0,
    exp: 0,
  };
}

function query(overrides: Partial<AuditQueryDto> = {}): AuditQueryDto {
  const dto = new AuditQueryDto();
  Object.assign(dto, overrides);
  return dto;
}

describe("AuditService", () => {
  const findMany = jest.fn();
  const count = jest.fn();
  const findById = jest.fn();
  const repository = { findMany, count, findById };
  const service = new AuditService(repository as never);

  beforeEach(() => jest.clearAllMocks());

  describe("findAll", () => {
    it("forces the caller's own org for ORG_ADMIN even if organizationId is passed", async () => {
      findMany.mockResolvedValue([]);
      count.mockResolvedValue(0);
      await service.findAll(orgAdmin("org-1"), query({ organizationId: "org-2" }));
      expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ organizationId: "org-1" }), {
        skip: 0,
        take: 20,
      });
      expect(count).toHaveBeenCalledWith(expect.objectContaining({ organizationId: "org-1" }));
    });

    it("lets SYSTEM_ADMINISTRATOR see every org when organizationId is omitted", async () => {
      findMany.mockResolvedValue([]);
      count.mockResolvedValue(0);
      await service.findAll(sysAdmin(), query());
      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: undefined }),
        {
          skip: 0,
          take: 20,
        },
      );
    });

    it("rejects a non-sysadmin without an organization instead of listing every org", async () => {
      const caller = { ...orgAdmin("org-1"), organization_id: null };
      await expect(service.findAll(caller, query())).rejects.toBeInstanceOf(ForbiddenException);
      expect(findMany).not.toHaveBeenCalled();
    });

    it("passes the action and role filters through to the repository", async () => {
      findMany.mockResolvedValue([]);
      count.mockResolvedValue(0);
      await service.findAll(sysAdmin(), query({ action: "user.invite", role: "SYSTEM" }));
      const expected = expect.objectContaining({ action: "user.invite", role: "SYSTEM" });
      expect(findMany).toHaveBeenCalledWith(expected, { skip: 0, take: 20 });
      expect(count).toHaveBeenCalledWith(expected);
    });

    it("lets SYSTEM_ADMINISTRATOR narrow to one org via organizationId", async () => {
      findMany.mockResolvedValue([]);
      count.mockResolvedValue(0);
      await service.findAll(sysAdmin(), query({ organizationId: "org-3" }));
      expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ organizationId: "org-3" }), {
        skip: 0,
        take: 20,
      });
    });

    it("passes entity/actor/from/to through to the repository filter", async () => {
      findMany.mockResolvedValue([]);
      count.mockResolvedValue(0);
      await service.findAll(
        sysAdmin(),
        query({ entity: "Listing", actor: "user-9", from: "2026-01-01T00:00:00.000Z" }),
      );
      expect(findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          entity: "Listing",
          actorId: "user-9",
          from: new Date("2026-01-01T00:00:00.000Z"),
        }),
        { skip: 0, take: 20 },
      );
    });

    it("returns the envelope shape with total/page/limit", async () => {
      findMany.mockResolvedValue([{ id: "log-1" }]);
      count.mockResolvedValue(1);
      const result = await service.findAll(orgAdmin("org-1"), query());
      expect(result).toEqual({ data: [{ id: "log-1" }], meta: { total: 1, page: 1, limit: 20 } });
    });
  });

  describe("findOne", () => {
    it("returns the row for SYSTEM_ADMINISTRATOR regardless of org", async () => {
      findById.mockResolvedValue({ id: "log-1", organization_id: "org-1" });
      const row = await service.findOne(sysAdmin(), "log-1");
      expect(row).toEqual({ id: "log-1", organization_id: "org-1" });
    });

    it("returns the row for ORG_ADMIN when it belongs to their own org", async () => {
      findById.mockResolvedValue({ id: "log-1", organization_id: "org-1" });
      const row = await service.findOne(orgAdmin("org-1"), "log-1");
      expect(row).toEqual({ id: "log-1", organization_id: "org-1" });
    });

    it("throws 404 for ORG_ADMIN when the row belongs to another org", async () => {
      findById.mockResolvedValue({ id: "log-1", organization_id: "org-2" });
      await expect(service.findOne(orgAdmin("org-1"), "log-1")).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it("throws 404 when the row does not exist", async () => {
      findById.mockResolvedValue(null);
      await expect(service.findOne(sysAdmin(), "missing")).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
