import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { ListingStatus, Role } from "@prisma/client";
import { AccessTokenPayload } from "../auth/auth.types";
import { CreateListingDto } from "./dto/create-listing.dto";
import { TransitionListingDto } from "./dto/transition-listing.dto";
import { UpdateListingDto } from "./dto/update-listing.dto";
import {
  ListingDetailResponse,
  ListingListItem,
  ListingResponse,
  toListingDetailResponse,
  toListingListItem,
  toListingResponse,
} from "./listing.mapper";
import { ListingsRepository } from "./listings.repository";
import { ChecklistEvaluator, ChecklistItem } from "./state-machine/checklist.evaluator";
import { ListingStateMachineService } from "./state-machine/listing-state-machine.service";

const AGENT_LOCKED_STATUSES: ListingStatus[] = [
  ListingStatus.APPROVED,
  ListingStatus.LIVE,
  ListingStatus.SUSPENDED,
  ListingStatus.ARCHIVED,
];

@Injectable()
export class ListingsService {
  constructor(
    private readonly repo: ListingsRepository,
    private readonly stateMachine: ListingStateMachineService,
    private readonly checklist: ChecklistEvaluator,
  ) {}

  async getAll(user: AccessTokenPayload): Promise<ListingListItem[]> {
    const ownerId = user.role === Role.OWNER ? user.sub : undefined;
    const rows = await this.repo.findAll(ownerId);
    return rows.map((r) => toListingListItem(r));
  }

  async getById(id: string, user: AccessTokenPayload): Promise<ListingDetailResponse> {
    const listing = await this.repo.findDetailById(id);
    if (!listing) {
      throw new NotFoundException("Listing not found");
    }
    if (user.role === Role.OWNER && listing.property?.owner_id !== user.sub) {
      // Do not leak existence of listings the owner does not own.
      throw new NotFoundException("Listing not found");
    }
    return toListingDetailResponse(listing);
  }

  async create(dto: CreateListingDto, organizationId: string): Promise<ListingResponse> {
    void organizationId; // organization_id is injected by the tenant extension on create.
    const created = await this.repo.create({
      title: dto.title,
      property_id: dto.property_id,
      assigned_agent_id: dto.assigned_agent_id,
      otaPlatforms: dto.ota_platforms ?? [],
      status: ListingStatus.DRAFT, // §3 — new listings always start as DRAFT.
    });
    return toListingResponse(created);
  }

  async update(
    id: string,
    dto: UpdateListingDto,
    user: AccessTokenPayload,
    organizationId: string,
  ): Promise<ListingResponse> {
    const existing = await this.repo.findFlatById(id);
    if (!existing) {
      throw new NotFoundException("Listing not found");
    }

    if (user.role === Role.AGENT) {
      if (existing.assigned_agent_id !== user.sub) {
        throw new ForbiddenException({
          code: "FORBIDDEN",
          message: "You are not assigned to this listing.",
        });
      }
      if (AGENT_LOCKED_STATUSES.includes(existing.status)) {
        throw new ForbiddenException({
          code: "FORBIDDEN",
          message: "This listing is locked for editing at its current stage.",
        });
      }
    }

    await this.repo.updateContent(id, organizationId, dto);

    // Derive DRAFT -> IN_PROGRESS on the first content write (routed through the state machine).
    if (existing.status === ListingStatus.DRAFT) {
      return this.stateMachine.transition(id, ListingStatus.IN_PROGRESS, {
        actorId: user.sub,
        role: user.role,
        organizationId,
      });
    }

    const updated = await this.repo.findFlatById(id);
    if (!updated) {
      throw new NotFoundException("Listing not found");
    }
    return toListingResponse(updated);
  }

  transition(
    id: string,
    dto: TransitionListingDto,
    user: AccessTokenPayload,
    organizationId: string,
  ): Promise<ListingResponse> {
    return this.stateMachine.transition(id, dto.status, {
      actorId: user.sub,
      role: user.role,
      organizationId,
      reason: dto.reason,
    });
  }

  async getChecklist(id: string): Promise<ChecklistItem[]> {
    const listing = await this.repo.findForChecklist(id);
    if (!listing) {
      throw new NotFoundException("Listing not found");
    }
    return this.checklist.evaluate({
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
    });
  }
}
