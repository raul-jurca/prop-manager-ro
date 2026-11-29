import { Listing, ListingStatus, Role } from "@prisma/client";
import { ApprovalsService } from "./approvals.service";
import { ApprovalsRepository } from "./approvals.repository";
import { OtaPublishQueue } from "./ota-publish-queue.interface";
import { ListingStateMachineService } from "../listings/state-machine/listing-state-machine.service";

describe("ApprovalsService", () => {
  const actor = { actorId: "user_1", role: Role.PUBLISHING_MANAGER };
  const organizationId = "org_1";
  const listingId = "listing_1";
  const returnedListing = { id: listingId, status: ListingStatus.APPROVED } as Listing;

  function build() {
    const repository = { findQueue: jest.fn() } as unknown as jest.Mocked<ApprovalsRepository>;
    const stateMachine = {
      transition: jest.fn().mockResolvedValue(returnedListing),
    } as unknown as jest.Mocked<ListingStateMachineService>;
    const otaPublishQueue = {
      enqueuePublish: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<OtaPublishQueue>;
    const service = new ApprovalsService(repository, stateMachine, otaPublishQueue);
    return { repository, stateMachine, otaPublishQueue, service };
  }

  it("getQueue delegates to the repository", async () => {
    const { repository, service } = build();
    (repository.findQueue as jest.Mock).mockResolvedValue([returnedListing]);

    const result = await service.getQueue();

    expect(repository.findQueue).toHaveBeenCalledWith();
    expect(result).toEqual([returnedListing]);
  });

  it("approve calls the state machine with target APPROVED and no reason", async () => {
    const { stateMachine, service } = build();

    const result = await service.approve(listingId, organizationId, actor);

    expect(stateMachine.transition).toHaveBeenCalledWith(listingId, ListingStatus.APPROVED, {
      actorId: actor.actorId,
      role: actor.role,
      organizationId,
    });
    expect(result).toBe(returnedListing);
  });

  it("returnToAgent calls the state machine with target RETURNED_TO_AGENT and the reason", async () => {
    const { stateMachine, service } = build();
    const reason = "Photos are blurry and the house rules section is empty.";

    await service.returnToAgent(listingId, organizationId, actor, reason);

    expect(stateMachine.transition).toHaveBeenCalledWith(
      listingId,
      ListingStatus.RETURNED_TO_AGENT,
      { actorId: actor.actorId, role: actor.role, organizationId, reason },
    );
  });

  it("suspend calls the state machine with target SUSPENDED and the reason", async () => {
    const { stateMachine, service } = build();
    const reason = "Owner requested a temporary pause.";

    await service.suspend(listingId, organizationId, actor, reason);

    expect(stateMachine.transition).toHaveBeenCalledWith(listingId, ListingStatus.SUSPENDED, {
      actorId: actor.actorId,
      role: actor.role,
      organizationId,
      reason,
    });
  });

  it("publish calls the state machine with target LIVE, then enqueues the OTA push job", async () => {
    const { stateMachine, otaPublishQueue, service } = build();

    const result = await service.publish(listingId, organizationId, actor);

    expect(stateMachine.transition).toHaveBeenCalledWith(listingId, ListingStatus.LIVE, {
      actorId: actor.actorId,
      role: actor.role,
      organizationId,
    });
    expect(otaPublishQueue.enqueuePublish).toHaveBeenCalledWith({ listingId, organizationId });
    expect(result).toBe(returnedListing);
  });

  it("publish does not enqueue the OTA push job if the transition rejects", async () => {
    const { stateMachine, otaPublishQueue, service } = build();
    stateMachine.transition.mockRejectedValueOnce(new Error("INVALID_TRANSITION"));

    await expect(service.publish(listingId, organizationId, actor)).rejects.toThrow(
      "INVALID_TRANSITION",
    );
    expect(otaPublishQueue.enqueuePublish).not.toHaveBeenCalled();
  });
});
