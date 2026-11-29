import { Injectable } from "@nestjs/common";
import { ListingStatus, Role } from "@prisma/client";
import { ListingStateMachineService } from "../listings/state-machine/listing-state-machine.service";
import { ListingResponse } from "../listings/listing.mapper";
import { ApprovalQueueItem, toApprovalQueueItem } from "./approval-queue.mapper";
import { ApprovalsRepository } from "./approvals.repository";

export interface ApprovalActor {
  actorId: string;
  role: Role;
}

@Injectable()
export class ApprovalsService {
  constructor(
    private readonly repository: ApprovalsRepository,
    private readonly stateMachine: ListingStateMachineService,
  ) {}

  async getQueue(): Promise<ApprovalQueueItem[]> {
    const rows = await this.repository.findQueue();
    return rows.map(toApprovalQueueItem);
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

  /** APPROVED → LIVE. The state machine queues the OTA push on any transition into LIVE. */
  publish(
    listingId: string,
    organizationId: string,
    actor: ApprovalActor,
  ): Promise<ListingResponse> {
    return this.stateMachine.transition(listingId, ListingStatus.LIVE, {
      actorId: actor.actorId,
      role: actor.role,
      organizationId,
    });
  }
}
