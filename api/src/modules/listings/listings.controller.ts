import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from "@nestjs/common";
import { Role } from "@prisma/client";
import { Audit } from "../../common/interceptors/audit.interceptor";
import { CheckAbilities } from "../../common/decorators/check-abilities.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { OrganizationId } from "../../common/decorators/organization-id.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { AccessTokenPayload } from "../auth/auth.types";
import { CreateListingDto } from "./dto/create-listing.dto";
import { TransitionListingDto } from "./dto/transition-listing.dto";
import { UpdateListingDto } from "./dto/update-listing.dto";
import { ListingDetailResponse, ListingListItem, ListingResponse } from "./listing.mapper";
import { ListingsService } from "./listings.service";
import { ChecklistItem } from "./state-machine/checklist.evaluator";

const READ_ROLES: Role[] = [
  Role.SYSTEM_ADMINISTRATOR,
  Role.ORG_ADMIN,
  Role.PUBLISHING_MANAGER,
  Role.AGENT,
  Role.OWNER,
  Role.DEVELOPER,
];

@Controller("listings")
export class ListingsController {
  constructor(private readonly listings: ListingsService) {}

  @Get()
  @Roles(...READ_ROLES)
  @CheckAbilities({ action: "read", subject: "Listing" })
  getAll(@CurrentUser() user: AccessTokenPayload): Promise<ListingListItem[]> {
    return this.listings.getAll(user);
  }

  @Get(":id")
  @Roles(...READ_ROLES)
  @CheckAbilities({ action: "read", subject: "Listing" })
  getById(
    @Param("id") id: string,
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<ListingDetailResponse> {
    return this.listings.getById(id, user);
  }

  @Post()
  @Roles(Role.AGENT, Role.ORG_ADMIN)
  @CheckAbilities({ action: "create", subject: "Listing" })
  @Audit({ action: "listing.create", entity: "Listing" })
  create(
    @Body() dto: CreateListingDto,
    @OrganizationId() organizationId: string,
  ): Promise<ListingResponse> {
    return this.listings.create(dto, organizationId);
  }

  @Patch(":id")
  @Roles(Role.AGENT, Role.ORG_ADMIN)
  @CheckAbilities({ action: "update", subject: "Listing" })
  @Audit({ action: "listing.update", entity: "Listing" })
  update(
    @Param("id") id: string,
    @Body() dto: UpdateListingDto,
    @CurrentUser() user: AccessTokenPayload,
    @OrganizationId() organizationId: string,
  ): Promise<ListingResponse> {
    return this.listings.update(id, dto, user, organizationId);
  }

  @Delete(":id/photos/:photoId")
  @Roles(Role.AGENT, Role.ORG_ADMIN)
  @CheckAbilities({ action: "update", subject: "Listing" })
  @Audit({ action: "listing.photo_delete", entity: "ListingPhoto", idParam: "photoId" })
  @HttpCode(204)
  deletePhoto(
    @Param("id") id: string,
    @Param("photoId") photoId: string,
    @CurrentUser() user: AccessTokenPayload,
    @OrganizationId() _organizationId: string, // resolves the tenant (sysadmin: 400 without one)
  ): Promise<void> {
    return this.listings.deletePhoto(id, photoId, user);
  }

  @Post(":id/transition")
  @Roles(Role.AGENT, Role.ORG_ADMIN, Role.PUBLISHING_MANAGER)
  @CheckAbilities({ action: "update", subject: "Listing" })
  @HttpCode(200)
  transition(
    @Param("id") id: string,
    @Body() dto: TransitionListingDto,
    @CurrentUser() user: AccessTokenPayload,
    @OrganizationId() organizationId: string,
  ): Promise<ListingResponse> {
    return this.listings.transition(id, dto, user, organizationId);
  }

  @Get(":id/checklist")
  @Roles(...READ_ROLES)
  @CheckAbilities({ action: "read", subject: "Listing" })
  getChecklist(@Param("id") id: string): Promise<ChecklistItem[]> {
    return this.listings.getChecklist(id);
  }
}
