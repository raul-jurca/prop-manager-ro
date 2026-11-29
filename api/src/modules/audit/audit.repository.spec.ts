import { AuditRepository, buildAuditWhere } from "./audit.repository";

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

  it("adds an exact action filter", () => {
    expect(buildAuditWhere({ action: "listing.transition" })).toEqual({
      action: "listing.transition",
    });
  });

  it("maps role=SYSTEM to actor_id IS NULL", () => {
    expect(buildAuditWhere({ role: "SYSTEM" })).toEqual({ AND: [{ actor_id: null }] });
  });

  it("keeps an actor filter alongside role=SYSTEM", () => {
    expect(buildAuditWhere({ actorId: "user-1", role: "SYSTEM" })).toEqual({
      actor_id: "user-1",
      AND: [{ actor_id: null }],
    });
  });

  it("maps any other role to the actor's role", () => {
    expect(buildAuditWhere({ role: "ORG_ADMIN" })).toEqual({ actor: { role: "ORG_ADMIN" } });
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

const INCLUDE = {
  actor: { select: { id: true, firstName: true, lastName: true, email: true, role: true } },
  organization: { select: { id: true, name: true } },
};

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
      include: INCLUDE,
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
    expect(await repository.findById("log-1")).toBeNull();
    expect(findUnique).toHaveBeenCalledWith({ where: { id: "log-1" }, include: INCLUDE });
  });

  it("maps the actor to { id, name, email, role } and keeps the organization", async () => {
    findUnique.mockResolvedValue({
      id: "log-1",
      action: "user.invite",
      actor: {
        id: "u1",
        firstName: "Ana",
        lastName: "Pop",
        email: "ana@x.ro",
        role: "ORG_ADMIN",
      },
      organization: { id: "org-1", name: "Org One" },
    });
    expect(await repository.findById("log-1")).toEqual({
      id: "log-1",
      action: "user.invite",
      actor: { id: "u1", name: "Ana Pop", email: "ana@x.ro", role: "ORG_ADMIN" },
      organization: { id: "org-1", name: "Org One" },
    });
  });

  it("keeps a null actor and organization (system rows)", async () => {
    findMany.mockResolvedValue([{ id: "log-2", actor: null, organization: null }]);
    expect(await repository.findMany({}, { skip: 0, take: 20 })).toEqual([
      { id: "log-2", actor: null, organization: null },
    ]);
  });
});
