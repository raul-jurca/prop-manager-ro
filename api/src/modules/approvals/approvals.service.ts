import { Inject, Injectable } from "@nestjs/common";
import { Listing, ListingStatus, Role } from "@prisma/client";
import { ListingStateMachineService } from "../listings/state-machine/listing-state-machine.service";
import { ListingResponse } from "../listings/listing.mapper";
import { ApprovalsRepository } from "./approvals.repository";
import { OTA_PUBLISH_QUEUE, OtaPublishQueue } from "./ota-publish-queue.interface";

export interface ApprovalActor {
  actorId: string;
  role: Role;
}

@Injectable()
export class ApprovalsService {
  constructor(
    private readonly repository: ApprovalsRepository,
    private readonly stateMachine: ListingStateMachineService,
    @Inject(OTA_PUBLISH_QUEUE) private readonly otaPublishQueue: OtaPublishQueue,
  ) {}

  getQueue(): Promise<Listing[]> {
    return this.repository.findQueue();
  }

  approve(
    listingId: string,
    organizationId: string,
    actor: ApprovalActor,
  ): Promise<ListingResponse> {
    return this.stateMachine.transition(listingId, ListingStatus.APPROVED, {
      actorId: actor.actorId,
      role: actor.role,
      organizationId,
    });
  }

  returnToAgent(
    listingId: string,
    organizationId: string,
    actor: ApprovalActor,
    reason: string,
  ): Promise<ListingResponse> {
    return this.stateMachine.transition(listingId, ListingStatus.RETURNED_TO_AGENT, {
      actorId: actor.actorId,
      role: actor.role,
      organizationId,
      reason,
    });
  }

  suspend(
    listingId: string,
    organizationId: string,
    actor: ApprovalActor,
    reason: string,
  ): Promise<ListingResponse> {
    return this.stateMachine.transition(listingId, ListingStatus.SUSPENDED, {
      actorId: actor.actorId,
      role: actor.role,
      organizationId,
      reason,
    });
  }

  async publish(
    listingId: string,
    organizationId: string,
    actor: ApprovalActor,
  ): Promise<ListingResponse> {
    const listing = await this.stateMachine.transition(listingId, ListingStatus.LIVE, {
      actorId: actor.actorId,
      role: actor.role,
      organizationId,
    });
    await this.otaPublishQueue.enqueuePublish({ listingId, organizationId });
    return listing;
  }
}
