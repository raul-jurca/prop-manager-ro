import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from "@nestjs/common";
import { ChecklistEvaluator } from "./checklist.evaluator";
import { ListingStateMachineService } from "./listing-state-machine.service";

function detail(overrides: Record<string, unknown> = {}) {
  return {
    id: "list_1",
    organization_id: "org_1",
    property_id: "prop_1",
    assigned_agent_id: "agent_1",
    title: "Listing",
    status: "IN_PROGRESS",
    otaPlatforms: [],
    returnReason: null,
    updated_at: new Date("2026-07-09T10:00:00.000Z"),
    property: { owner_id: "owner_1" },
    photos: [],
    documents: [],
    amenities: [],
    pricing: null,
    houseRules: "",
    description: "",
    defaultAvailability: null,
    checkinInfo: "",
    checkinDays: [],
    ...overrides,
  };
}

function make(detailRow: Record<string, unknown> | null) {
  const repo = {
    findDetailById: jest.fn().mockResolvedValue(detailRow),
    applyTransition: jest
      .fn()
      .mockImplementation(({ toStatus }: { toStatus: string }) =>
        Promise.resolve({ ...detail(), status: toStatus }),
      ),
  };
  const realtime = { emitListingStatusChanged: jest.fn() };
  const notifications = { create: jest.fn().mockResolvedValue({}) };
  const service = new ListingStateMachineService(
    repo as never,
    new ChecklistEvaluator(),
    realtime as never,
    notifications as never,
  );
  return { service, repo, realtime, notifications };
}

const agentCtx = { actorId: "agent_1", role: "AGENT" as const, organizationId: "org_1" };
const mgrCtx = { actorId: "mgr_1", role: "PUBLISHING_MANAGER" as const, organizationId: "org_1" };
const adminCtx = { actorId: "admin_1", role: "ORG_ADMIN" as const, organizationId: "org_1" };

describe("ListingStateMachineService.transition", () => {
  it("404 when the listing is not found / not in tenant", async () => {
    const { service } = make(null);
    await expect(service.transition("nope", "IN_PROGRESS", agentCtx)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it("409 INVALID_TRANSITION for an illegal pair", async () => {
    const { service } = make(detail({ status: "DRAFT" }));
    await expect(service.transition("list_1", "LIVE", adminCtx)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it("403 when a non-assigned agent submits", async () => {
    const { service } = make(detail({ status: "IN_PROGRESS", assigned_agent_id: "other" }));
    await expect(
      service.transition("list_1", "READY_FOR_APPROVAL", agentCtx),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("403 when a manager attempts an agent-only transition", async () => {
    const { service } = make(detail({ status: "IN_PROGRESS" }));
    await expect(service.transition("list_1", "READY_FOR_APPROVAL", mgrCtx)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it("403 on cross-tenant org mismatch", async () => {
    const { service } = make(detail({ organization_id: "org_other" }));
    await expect(
      service.transition("list_1", "READY_FOR_APPROVAL", { ...agentCtx, organizationId: "org_1" }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("422 CHECKLIST_INCOMPLETE with failing items on → READY_FOR_APPROVAL", async () => {
    const { service, repo } = make(detail({ status: "IN_PROGRESS" }));
    await expect(
      service.transition("list_1", "READY_FOR_APPROVAL", agentCtx),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: "CHECKLIST_INCOMPLETE",
        items: expect.arrayContaining([expect.objectContaining({ id: "photos" })]),
      }),
    });
    expect(repo.applyTransition).not.toHaveBeenCalled();
  });

  it("succeeds on → READY_FOR_APPROVAL when the checklist passes; emits + persists", async () => {
    const complete = detail({
      status: "IN_PROGRESS",
      title: "Great listing",
      description: "x".repeat(200),
      houseRules: "No smoking indoors, please respect the neighbours.",
      defaultAvailability: "available",
      checkinInfo: "Self check-in with a lockbox next to the door.",
      checkinDays: ["mon", "tue"],
      photos: Array.from({ length: 10 }, (_, i) => ({ id: `p${i}` })),
      amenities: [{ key: "WiFi" }, { key: "AC" }, { key: "Parking" }],
      documents: [
        { kind: "contract" },
        { kind: "autorizatie" },
        { kind: "energetic" },
        { kind: "buletin" },
        { kind: "iban" },
      ],
      pricing: { minPrice: 100, defaultPrice: 200, cleaningFee: 80, cityTax: 5 },
    });
    const { service, repo, realtime } = make(complete);
    const result = await service.transition("list_1", "READY_FOR_APPROVAL", agentCtx);
    expect(result.status).toBe("READY_FOR_APPROVAL");
    expect(repo.applyTransition).toHaveBeenCalledTimes(1);
    expect(realtime.emitListingStatusChanged).toHaveBeenCalledWith(
      "org_1",
      expect.objectContaining({
        listingId: "list_1",
        from: "IN_PROGRESS",
        to: "READY_FOR_APPROVAL",
      }),
    );
  });

  it("400 when a return reason is shorter than 20 chars", async () => {
    const { service } = make(detail({ status: "PENDING_APPROVAL" }));
    await expect(
      service.transition("list_1", "RETURNED_TO_AGENT", { ...mgrCtx, reason: "too short" }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("persists returnReason on a valid return and notifies the agent", async () => {
    const { service, repo, notifications } = make(detail({ status: "PENDING_APPROVAL" }));
    await service.transition("list_1", "RETURNED_TO_AGENT", {
      ...mgrCtx,
      reason: "Please replace the low-resolution photos and expand the description.",
    });
    expect(repo.applyTransition).toHaveBeenCalledWith(
      expect.objectContaining({ returnReason: expect.stringContaining("Please replace") }),
    );
    expect(notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "agent_1", type: "LISTING_RETURNED" }),
    );
  });

  it("400 when a suspend reason is shorter than 10 chars", async () => {
    const { service } = make(detail({ status: "LIVE" }));
    await expect(
      service.transition("list_1", "SUSPENDED", { ...mgrCtx, reason: "short" }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("publish (→ LIVE) notifies both the assigned agent and the property owner", async () => {
    const { service, notifications } = make(detail({ status: "APPROVED" }));
    await service.transition("list_1", "LIVE", mgrCtx);
    const targets = notifications.create.mock.calls.map((c: [{ userId: string }]) => c[0].userId);
    expect(targets).toEqual(expect.arrayContaining(["agent_1", "owner_1"]));
  });

  it("ORG_ADMIN may archive from any state (super-user)", async () => {
    const { service, repo } = make(detail({ status: "LIVE" }));
    const result = await service.transition("list_1", "ARCHIVED", adminCtx);
    expect(result.status).toBe("ARCHIVED");
    expect(repo.applyTransition).toHaveBeenCalled();
  });
});
