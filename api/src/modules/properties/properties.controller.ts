import { Body, Controller, Get, Param, Patch, Post } from "@nestjs/common";
import { Role } from "@prisma/client";
import { CheckAbilities } from "../../common/decorators/check-abilities.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { OrganizationId } from "../../common/decorators/organization-id.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { Audit } from "../../common/interceptors/audit.interceptor";
import { AccessTokenPayload } from "../auth/auth.types";
import { CreatePropertyDto } from "./dto/create-property.dto";
import { UpdatePropertyDto } from "./dto/update-property.dto";
import { PropertyResponse } from "./property.mapper";
import { PropertiesService } from "./properties.service";

@Controller("properties")
export class PropertiesController {
  constructor(private readonly properties: PropertiesService) {}

  // GET /api/properties?organizationId= — "all authenticated" (api/CLAUDE.md §3). No @Roles: every
  // role passes. For SYSTEM_ADMINISTRATOR, ?organizationId= is read by the global TenantInterceptor;
  // @OrganizationId() throws 400 if a sysadmin omits it (no unscoped "list everything" mode here).
  @Get()
  @CheckAbilities({ action: "read", subject: "Property" })
  findAll(
    @CurrentUser() user: AccessTokenPayload,
    @OrganizationId() organizationId: string,
  ): Promise<PropertyResponse[]> {
    return this.properties.findAll(user, organizationId);
  }

  @Get(":id")
  @CheckAbilities({ action: "read", subject: "Property" })
  findOne(
    @OrganizationId() organizationId: string,
    @Param("id") id: string,
  ): Promise<PropertyResponse> {
    return this.properties.findOne(organizationId, id);
  }

  @Post()
  @Roles(Role.ORG_ADMIN, Role.AGENT, Role.OWNER)
  @CheckAbilities({ action: "create", subject: "Property" })
  @Audit({ action: "property.create", entity: "Property" })
  create(
    @CurrentUser() user: AccessTokenPayload,
    @OrganizationId() organizationId: string,
    @Body() dto: CreatePropertyDto,
  ): Promise<PropertyResponse> {
    return this.properties.create(user, organizationId, dto);
  }

  @Patch(":id")
  @Roles(Role.ORG_ADMIN, Role.AGENT, Role.OWNER)
  @CheckAbilities({ action: "update", subject: "Property" })
  @Audit({ action: "property.update", entity: "Property" })
  update(
    @CurrentUser() user: AccessTokenPayload,
    @OrganizationId() organizationId: string,
    @Param("id") id: string,
    @Body() dto: UpdatePropertyDto,
  ): Promise<PropertyResponse> {
    return this.properties.update(user, organizationId, id, dto);
  }
}
