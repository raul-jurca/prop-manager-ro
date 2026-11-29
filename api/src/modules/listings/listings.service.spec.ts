import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { ChecklistEvaluator } from "./state-machine/checklist.evaluator";
import { ListingsService } from "./listings.service";

const flat = (o: Record<string, unknown> = {}) => ({
  id: "list_1",
  property_id: "prop_1",
  title: "Listing",
  status: "IN_PROGRESS",
  assigned_agent_id: "agent_1",
  updated_at: new Date("2026-07-09T10:00:00.000Z"),
  otaPlatforms: [],
  returnReason: null,
  organization_id: "org_1",
  ...o,
});

function make() {
  const repo = {
    findAll: jest.fn().mockResolvedValue([
      {
        ...flat(),
        assignedAgent: { firstName: "Aria", lastName: "Agent" },
        property: { owner: { firstName: "Otto", lastName: "Owner" } },
      },
    ]),
    findFlatById: jest.fn().mockResolvedValue(flat()),
    findDetailById: jest.fn().mockResolvedValue({
      ...flat(),
      organization_id: "org_1",
      property: { owner_id: "owner_1" },
      photos: [],
      documents: [],
      amenities: [],
      pricing: null,
    }),
    findForChecklist: jest.fn().mockResolvedValue({
      ...flat(),
      photos: [],
      amenities: [],
      documents: [],
      pricing: null,
      houseRules: "",
      description: "",
      defaultAvailability: null,
      checkinInfo: "",
      checkinDays: [],
    }),
    create: jest
      .fn()
      .mockImplementation((d: Record<string, unknown>) =>
        Promise.resolve(flat({ ...d, id: "list_new" })),
      ),
    updateContent: jest.fn().mockResolvedValue(flat()),
    deletePhoto: jest
      .fn()
      .mockResolvedValue("org_1/listings/list_1/photos/0b3c1f9e-8d2a-4c47-9f3e-1a2b3c4d5e6f.jpg"),
  };
  const storage = { deleteObject: jest.fn().mockResolvedValue(undefined) };
  const stateMachine = {
    transition: jest.fn().mockResolvedValue({ id: "list_1", status: "IN_PROGRESS" }),
  };
  const service = new ListingsService(
    repo as never,
    stateMachine as never,
    new ChecklistEvaluator(),
    storage as never,
  );
  return { service, repo, stateMachine, storage };
}

const agent = { sub: "agent_1", role: "AGENT" as const, organization_id: "org_1" };
const owner = { sub: "owner_1", role: "OWNER" as const, organization_id: "org_1" };
const admin = { sub: "admin_1", role: "ORG_ADMIN" as const, organization_id: "org_1" };

describe("ListingsService", () => {
  it("getAll filters by owner for OWNER role", async () => {
    const { service, repo } = make();
    const items = await service.getAll(owner as never);
    expect(repo.findAll).toHaveBeenCalledWith("owner_1");
    expect(items[0]).toMatchObject({ assigned_agent_name: "Aria Agent", owner_name: "Otto Owner" });
    await service.getAll(agent as never);
    expect(repo.findAll).toHaveBeenLastCalledWith(undefined);
  });

  it("create always seeds DRAFT and ignores an incoming status", async () => {
    const { service, repo } = make();
    const res = await service.create(
      {
        title: "New",
        property_id: "prop_1",
        assigned_agent_id: "agent_1",
        status: "LIVE",
      },
      "org_1",
    );
    expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ status: "DRAFT" }));
    expect(res.status).toBe("DRAFT");
  });

  it("update on a DRAFT listing derives DRAFT -> IN_PROGRESS via the state machine", async () => {
    const { service, repo, stateMachine } = make();
    repo.findFlatById.mockResolvedValueOnce(flat({ status: "DRAFT" }));
    await service.update("list_1", { title: "Edited" }, agent as never, "org_1");
    expect(repo.updateContent).toHaveBeenCalledWith("list_1", "org_1", { title: "Edited" });
    expect(stateMachine.transition).toHaveBeenCalledWith("list_1", "IN_PROGRESS", {
      actorId: "agent_1",
      role: "AGENT",
      organizationId: "org_1",
    });
  });

  it("update does NOT re-transition a non-DRAFT listing", async () => {
    const { service, stateMachine } = make();
    await service.update("list_1", { title: "Edited" }, agent as never, "org_1");
    expect(stateMachine.transition).not.toHaveBeenCalled();
  });

  it("update forbids a non-assigned agent", async () => {
    const { service, repo } = make();
    repo.findFlatById.mockResolvedValueOnce(flat({ assigned_agent_id: "someone_else" }));
    await expect(
      service.update("list_1", { title: "x" }, agent as never, "org_1"),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("update forbids an agent editing a locked (APPROVED) listing", async () => {
    const { service, repo } = make();
    repo.findFlatById.mockResolvedValueOnce(flat({ status: "APPROVED" }));
    await expect(
      service.update("list_1", { title: "x" }, agent as never, "org_1"),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("update allows ORG_ADMIN to edit a locked listing", async () => {
    const { service, repo } = make();
    repo.findFlatById.mockResolvedValueOnce(flat({ status: "APPROVED" }));
    await expect(
      service.update("list_1", { title: "x" }, admin as never, "org_1"),
    ).resolves.toBeDefined();
  });

  it("getById 404 when missing", async () => {
    const { service, repo } = make();
    repo.findDetailById.mockResolvedValueOnce(null);
    await expect(service.getById("nope", agent as never)).rejects.toBeInstanceOf(NotFoundException);
  });

  it("getById 404 for an OWNER on someone else's listing", async () => {
    const { service, repo } = make();
    repo.findDetailById.mockResolvedValueOnce({
      ...flat(),
      organization_id: "org_1",
      property: { owner_id: "different_owner" },
      photos: [],
      documents: [],
      amenities: [],
      pricing: null,
    });
    await expect(service.getById("list_1", owner as never)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it("getChecklist 404 when missing, else returns 7 items", async () => {
    const { service, repo } = make();
    const items = await service.getChecklist("list_1");
    expect(items).toHaveLength(7);
    repo.findForChecklist.mockResolvedValueOnce(null);
    await expect(service.getChecklist("nope")).rejects.toBeInstanceOf(NotFoundException);
  });

  describe("deletePhoto", () => {
    it("deletes the row, then the object (best effort) for the assigned agent", async () => {
      const { service, repo, storage } = make();
      await service.deletePhoto("list_1", "ph_1", agent as never);
      expect(repo.deletePhoto).toHaveBeenCalledWith("list_1", "ph_1");
      expect(storage.deleteObject).toHaveBeenCalledWith(
        "org_1/listings/list_1/photos/0b3c1f9e-8d2a-4c47-9f3e-1a2b3c4d5e6f.jpg",
      );
      expect(repo.deletePhoto.mock.invocationCallOrder[0]).toBeLessThan(
        storage.deleteObject.mock.invocationCallOrder[0],
      );
    });

    it("404 when the listing is not in the tenant, and when the photo is not on it", async () => {
      const { service, repo, storage } = make();
      repo.findFlatById.mockResolvedValueOnce(null);
      await expect(service.deletePhoto("nope", "ph_1", agent as never)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      repo.deletePhoto.mockResolvedValueOnce(null);
      await expect(service.deletePhoto("list_1", "ph_x", agent as never)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(storage.deleteObject).not.toHaveBeenCalled();
    });

    it("applies the edit policy (locked listing → 403 for the agent, no delete)", async () => {
      const { service, repo } = make();
      repo.findFlatById.mockResolvedValueOnce(flat({ status: "LIVE" }));
      await expect(service.deletePhoto("list_1", "ph_1", agent as never)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(repo.deletePhoto).not.toHaveBeenCalled();
    });

    it("keeps a seeded / foreign key: row deleted, no object delete", async () => {
      const { service, repo, storage } = make();
      repo.deletePhoto.mockResolvedValueOnce("org_1/photo/seed-1.jpg");
      await service.deletePhoto("list_1", "ph_1", admin as never);
      expect(storage.deleteObject).not.toHaveBeenCalled();
    });
  });
});
