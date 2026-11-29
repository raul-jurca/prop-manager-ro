import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from "@nestjs/common";
import { ListingStatus, NotificationType, OtaPlatform, Role } from "@prisma/client";
import { NotificationsService } from "../../notifications/notifications.service";
import { OTA_PUBLISH_QUEUE, OtaPublishQueue } from "../../ota/ota-publish-queue";
import { RealtimeService } from "../../realtime/realtime.service";
import { ListingResponse, toListingResponse } from "../listing.mapper";
import { ListingDetailRow, ListingsRepository } from "../listings.repository";
import { ChecklistEvaluator, ChecklistInput } from "./checklist.evaluator";
import { isValidTransition, transitionRule } from "./valid-transitions";

const MIN_RETURN_REASON = 20;
const MIN_SUSPEND_REASON = 10;

export interface TransitionContext {
  actorId: string;
  role: Role;
  organizationId: string;
  reason?: string;
}

@Injectable()
export class ListingStateMachineService {
  private readonly logger = new Logger(ListingStateMachineService.name);

  constructor(
    private readonly repo: ListingsRepository,
    private readonly checklist: ChecklistEvaluator,
    private readonly realtime: RealtimeService,
    private readonly notifications: NotificationsService,
    @Inject(OTA_PUBLISH_QUEUE) private readonly otaPublishQueue: OtaPublishQueue,
  ) {}

  async transition(
    listingId: string,
    toStatus: ListingStatus,
    ctx: TransitionContext,
  ): Promise<ListingResponse> {
    const listing = await this.repo.findDetailById(listingId);
    if (!listing) {
      throw new NotFoundException("Listing not found");
    }

    // Step 3 — organization isolation (defence in depth; tenant client already scoped the read).
    if (ctx.role !== Role.SYSTEM_ADMINISTRATOR && listing.organization_id !== ctx.organizationId) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "Cross-tenant listing access denied.",
      });
    }

    const from = listing.status;

    // Guard — legal transition
    if (!isValidTransition(from, toStatus)) {
      throw new ConflictException({
        code: "INVALID_TRANSITION",
        message: `Cannot transition a listing from ${from} to ${toStatus}.`,
      });
    }

    // Step 2 — role authorization
    this.authorize(from, toStatus, listing.assigned_agent_id, ctx);

    // Step 4 — reason length + reason columns
    let returnReason: string | null | undefined;
    let suspendReason: string | null | undefined;
    if (toStatus === ListingStatus.RETURNED_TO_AGENT) {
      const reason = ctx.reason?.trim() ?? "";
      if (reason.length < MIN_RETURN_REASON) {
        throw new BadRequestException({
          code: "VALIDATION_ERROR",
          message: `A return reason of at least ${MIN_RETURN_REASON} characters is required.`,
        });
      }
      returnReason = reason;
    }
    if (toStatus === ListingStatus.SUSPENDED) {
      const reason = ctx.reason?.trim() ?? "";
      if (reason.length < MIN_SUSPEND_REASON) {
        throw new BadRequestException({
          code: "VALIDATION_ERROR",
          message: `A suspend reason of at least ${MIN_SUSPEND_REASON} characters is required.`,
        });
      }
      suspendReason = reason;
    }

    // Step 1 — checklist re-evaluation on entry to READY_FOR_APPROVAL
    if (toStatus === ListingStatus.READY_FOR_APPROVAL) {
      const failing = this.checklist
        .evaluate(this.toChecklistInput(listing))
        .filter((item) => !item.done);
      if (failing.length > 0) {
        throw new UnprocessableEntityException({
          code: "CHECKLIST_INCOMPLETE",
          message: "Listing checklist is incomplete.",
          items: failing.map(({ id, label }) => ({ id, label })),
        });
      }
    }

    // Steps 5 + 6 — persist transition + status-transition row + audit row in one txn
    const updated = await this.repo.applyTransition({
      id: listingId,
      organizationId: listing.organization_id,
      fromStatus: from,
      toStatus,
      actorId: ctx.actorId,
      reason: ctx.reason?.trim(),
      returnReason,
      suspendReason,
      before: { status: from },
      after: { status: toStatus },
    });

    // Step 7a — realtime broadcast
    this.realtime.emitListingStatusChanged(listing.organization_id, {
      listingId,
      from,
      to: toStatus,
      reason: ctx.reason?.trim(),
    });

    // Step 7b — notifications
    await this.notify(toStatus, listing, updated.title);

    // Step 8 — OTA push on any path into LIVE (approvals publish or the generic transition).
    if (toStatus === ListingStatus.LIVE) {
      await this.enqueueOtaPublish(listingId, listing.organization_id, updated.otaPlatforms);
    }

    return toListingResponse(updated);
  }

  /**
   * The transition is already committed, so an enqueue failure (e.g. Redis down) must not fail
   * the request: it is logged; OtaService has already marked the affected channels FAILED so they
   * can be resynced from /manager/ota.
   */
  private async enqueueOtaPublish(
    listingId: string,
    organizationId: string,
    platforms: readonly OtaPlatform[],
  ): Promise<void> {
    try {
      await this.otaPublishQueue.enqueuePublish({ listingId, organizationId, platforms });
    } catch (err: unknown) {
      this.logger.error(
        `OTA publish enqueue failed for listing ${listingId}`,
        err instanceof Error ? err.stack : String(err),
      );
    }
  }

  private authorize(
    from: ListingStatus,
    to: ListingStatus,
    assignedAgentId: string,
    ctx: TransitionContext,
  ): void {
    // Super-users within the org — ORG_ADMIN "manage Listing", SYSTEM_ADMINISTRATOR bypass.
    if (ctx.role === Role.SYSTEM_ADMINISTRATOR || ctx.role === Role.ORG_ADMIN) {
      return;
    }
    const rule = transitionRule(from, to);
    if (!rule || !rule.roles.includes(ctx.role)) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: `Role ${ctx.role} may not transition a listing from ${from} to ${to}.`,
      });
    }
    if (rule.requiresAssignedAgent && ctx.role === Role.AGENT && assignedAgentId !== ctx.actorId) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "Only the assigned agent may perform this action.",
      });
    }
  }

  private toChecklistInput(listing: ListingDetailRow): ChecklistInput {
    return {
      title: listing.title,
      description: listing.description,
      houseRules: listing.houseRules,
      defaultAvailability: listing.defaultAvailability,
      checkinInfo: listing.checkinInfo,
      checkinDays: listing.checkinDays,
      photos: listing.photos.map((p) => ({ id: p.id })),
      amenities: listing.amenities.map((a) => ({ key: a.key })),
      documents: listing.documents.map((d) => ({ kind: d.kind })),
      pricing: listing.pricing
        ? {
            minPrice: listing.pricing.minPrice,
            defaultPrice: listing.pricing.defaultPrice,
            cleaningFee: listing.pricing.cleaningFee,
            cityTax: listing.pricing.cityTax,
          }
        : null,
    };
  }

  private async notify(to: ListingStatus, listing: ListingDetailRow, title: string): Promise<void> {
    const orgId = listing.organization_id;
    const agentId = listing.assigned_agent_id;
    const ownerId = listing.property?.owner_id;
    const label = `Listing "${title}"`;

    const push = (userId: string, type: NotificationType, body: string): Promise<unknown> =>
      this.notifications.create({
        userId,
        organizationId: orgId,
        type,
        title: label,
        body,
        // Link payload: lets clients route a click to the listing.
        payload: { listingId: listing.id, status: to },
      });

    switch (to) {
      case ListingStatus.RETURNED_TO_AGENT:
        await push(
          agentId,
          NotificationType.LISTING_RETURNED,
          "Your listing was returned for changes.",
        );
        break;
      case ListingStatus.APPROVED:
        await push(agentId, NotificationType.LISTING_APPROVED, "Your listing was approved.");
        break;
      case ListingStatus.LIVE:
        await push(agentId, NotificationType.LISTING_PUBLISHED, "Your listing is now live.");
        if (ownerId) {
          await push(
            ownerId,
            NotificationType.LISTING_PUBLISHED,
            "Your property listing is now live.",
          );
        }
        break;
      case ListingStatus.SUSPENDED:
        await push(agentId, NotificationType.GENERIC, "Your listing was suspended.");
        if (ownerId) {
          await push(ownerId, NotificationType.GENERIC, "Your property listing was suspended.");
        }
        break;
      default:
        break;
    }
  }
}
