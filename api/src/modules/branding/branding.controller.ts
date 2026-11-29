import { Body, Controller, Get, Param, Patch } from "@nestjs/common";
import { Role } from "@prisma/client";
import { CheckAbilities } from "../../common/decorators/check-abilities.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Public } from "../../common/decorators/public.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { Audit } from "../../common/interceptors/audit.interceptor";
import { AccessTokenPayload } from "../auth/auth.types";
import { BrandingService } from "./branding.service";
import { TenantBrandingResponse } from "./branding.types";
import { UpdateBrandingDto } from "./dto/update-branding.dto";

@Controller("branding")
export class BrandingController {
  constructor(private readonly branding: BrandingService) {}

  @Get(":orgId")
  @Roles(
    Role.SYSTEM_ADMINISTRATOR,
    Role.ORG_ADMIN,
    Role.PUBLISHING_MANAGER,
    Role.AGENT,
    Role.OWNER,
    Role.DEVELOPER,
  )
  @CheckAbilities({ action: "read", subject: "TenantBranding" })
  getByOrgId(
    @Param("orgId") orgId: string,
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<TenantBrandingResponse> {
    return this.branding.getByOrgId(orgId, user);
  }

  @Patch(":orgId")
  @Roles(Role.SYSTEM_ADMINISTRATOR, Role.ORG_ADMIN)
  @CheckAbilities({ action: "update", subject: "TenantBranding" })
  @Audit({ action: "branding.update", entity: "TenantBranding" })
  updateByOrgId(
    @Param("orgId") orgId: string,
    @Body() dto: UpdateBrandingDto,
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<TenantBrandingResponse> {
    return this.branding.updateByOrgId(orgId, dto, user);
  }

  @Public()
  @Get("by-slug/:slug")
  getBySlug(@Param("slug") slug: string): Promise<TenantBrandingResponse> {
    return this.branding.getBySlug(slug);
  }
}
