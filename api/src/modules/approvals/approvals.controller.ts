import { Body, Controller, Get, HttpCode, Param, Post } from "@nestjs/common";
import { Role } from "@prisma/client";
import { Audit } from "../../common/interceptors/audit.interceptor";
import { CheckAbilities } from "../../common/decorators/check-abilities.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { OrganizationId } from "../../common/decorators/organization-id.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { AccessTokenPayload } from "../auth/auth.types";
import { ListingResponse } from "../listings/listing.mapper";
import { ApprovalQueueItem } from "./approval-queue.mapper";
import { ApprovalsService } from "./approvals.service";
import { ReturnListingDto } from "./dto/return-listing.dto";
import { SuspendListingDto } from "./dto/suspend-listing.dto";

@Controller("approvals")
@Roles(Role.PUBLISHING_MANAGER)
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalsService) {}

  @Get("queue")
  @CheckAbilities({ action: "read", subject: "Listing" })
  getQueue(): Promise<ApprovalQueueItem[]> {
    return this.approvals.getQueue();
  }

  @Post(":listingId/approve")
  @HttpCode(200)
  @CheckAbilities({ action: "update", subject: "Listing" })
  @Audit({ action: "listing.approve", entity: "Listing" })
  approve(
    @Param("listingId") listingId: string,
    @OrganizationId() organizationId: string,
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<ListingResponse> {
    return this.approvals.approve(listingId, organizationId, {
      actorId: user.sub,
      role: user.role,
    });
  }

  @Post(":listingId/return")
  @HttpCode(200)
  @CheckAbilities({ action: "update", subject: "Listing" })
  @Audit({ action: "listing.return", entity: "Listing" })
  returnToAgent(
    @Param("listingId") listingId: string,
    @Body() dto: ReturnListingDto,
    @OrganizationId() organizationId: string,
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<ListingResponse> {
    return this.approvals.returnToAgent(
      listingId,
      organizationId,
      { actorId: user.sub, role: user.role },
      dto.reason,
    );
  }

  @Post(":listingId/suspend")
  @HttpCode(200)
  @CheckAbilities({ action: "update", subject: "Listing" })
  @Audit({ action: "listing.suspend", entity: "Listing" })
  suspend(
    @Param("listingId") listingId: string,
    @Body() dto: SuspendListingDto,
    @OrganizationId() organizationId: string,
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<ListingResponse> {
    return this.approvals.suspend(
      listingId,
      organizationId,
      { actorId: user.sub, role: user.role },
      dto.reason,
    );
  }

  @Post(":listingId/publish")
  @HttpCode(200)
  @CheckAbilities({ action: "update", subject: "Listing" })
  @Audit({ action: "listing.publish", entity: "Listing" })
  publish(
    @Param("listingId") listingId: string,
    @OrganizationId() organizationId: string,
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<ListingResponse> {
    return this.approvals.publish(listingId, organizationId, {
      actorId: user.sub,
      role: user.role,
    });
  }
}
