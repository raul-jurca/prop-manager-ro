import { AuditRepository, buildAuditWhere } from "./audit.repository";
import { PrismaService } from "../../prisma/prisma.service";

describe("buildAuditWhere", () => {
  it("returns an empty where when no filter fields are set", () => {
    expect(buildAuditWhere({})).toEqual({});
  });

  it("adds organization_id when organizationId is set", () => {
    expect(buildAuditWhere({ organizationId: "org-1" })).toEqual({ organization_id: "org-1" });
  });

  it("adds entity and actor_id filters", () => {
    expect(buildAuditWhere({ entity: "Listing", actorId: "user-1" })).toEqual({
      entity: "Listing",
      actor_id: "user-1",
    });
  });

  it("builds a created_at range from from/to", () => {
    const from = new Date("2026-01-01T00:00:00.000Z");
    const to = new Date("2026-01-31T23:59:59.000Z");
    expect(buildAuditWhere({ from, to })).toEqual({ created_at: { gte: from, lte: to } });
  });

  it("builds a created_at range with only from", () => {
    const from = new Date("2026-01-01T00:00:00.000Z");
    expect(buildAuditWhere({ from })).toEqual({ created_at: { gte: from } });
  });

  it("combines every filter field", () => {
    const from = new Date("2026-01-01T00:00:00.000Z");
    expect(
      buildAuditWhere({ organizationId: "org-1", entity: "Listing", actorId: "user-1", from }),
    ).toEqual({
      organization_id: "org-1",
      entity: "Listing",
      actor_id: "user-1",
      created_at: { gte: from },
    });
  });
});

describe("AuditRepository", () => {
  const findMany = jest.fn();
  const count = jest.fn();
  const findUnique = jest.fn();
  const prisma = { auditLog: { findMany, count, findUnique } };
  const repository = new AuditRepository(prisma as never);

  beforeEach(() => {
    findMany.mockReset();
    count.mockReset();
    findUnique.mockReset();
  });

  it("findMany passes the built where, order, and pagination through", async () => {
    findMany.mockResolvedValue([]);
    await repository.findMany({ organizationId: "org-1" }, { skip: 20, take: 10 });
    expect(findMany).toHaveBeenCalledWith({
      where: { organization_id: "org-1" },
      orderBy: { created_at: "desc" },
      skip: 20,
      take: 10,
    });
  });

  it("count passes the built where through", async () => {
    count.mockResolvedValue(3);
    const total = await repository.count({ entity: "Listing" });
    expect(count).toHaveBeenCalledWith({ where: { entity: "Listing" } });
    expect(total).toBe(3);
  });

  it("findById looks up by id with the base (non-tenant) client", async () => {
    findUnique.mockResolvedValue(null);
    await repository.findById("log-1");
    expect(findUnique).toHaveBeenCalledWith({ where: { id: "log-1" } });
  });
});
