import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { CheckAbilities } from "../../common/decorators/check-abilities.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { PaginationQueryDto } from "../../common/dto/pagination-query.dto";
import { Audit } from "../../common/interceptors/audit.interceptor";
import { AccessTokenPayload } from "../auth/auth.types";
import { CreateOrganizationDto } from "./dto/create-organization.dto";
import { ReplaceOrganizationDto } from "./dto/replace-organization.dto";
import { UpdateOrganizationDto } from "./dto/update-organization.dto";
import { OrganizationsListResult, OrganizationsService } from "./organizations.service";
import { SystemOrganization } from "./organizations.types";

@Controller("organizations")
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Get()
  @Roles("SYSTEM_ADMINISTRATOR")
  @CheckAbilities({ action: "read", subject: "Organization" })
  findAll(@Query() query: PaginationQueryDto): Promise<OrganizationsListResult> {
    return this.organizations.findAll(query);
  }

  @Get(":id")
  @Roles("SYSTEM_ADMINISTRATOR", "ORG_ADMIN")
  @CheckAbilities({ action: "read", subject: "Organization" })
  findOne(
    @Param("id") id: string,
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<SystemOrganization> {
    return this.organizations.findById(id, user);
  }

  @Post()
  @Roles("SYSTEM_ADMINISTRATOR")
  @CheckAbilities({ action: "create", subject: "Organization" })
  @Audit({ action: "organization.create", entity: "Organization" })
  create(@Body() dto: CreateOrganizationDto): Promise<SystemOrganization> {
    return this.organizations.create(dto);
  }

  @Patch(":id")
  @Roles("SYSTEM_ADMINISTRATOR", "ORG_ADMIN")
  @CheckAbilities({ action: "update", subject: "Organization" })
  @Audit({ action: "organization.update", entity: "Organization" })
  update(
    @Param("id") id: string,
    @Body() dto: UpdateOrganizationDto,
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<SystemOrganization> {
    return this.organizations.update(id, dto, user);
  }

  @Put(":id")
  @Roles("SYSTEM_ADMINISTRATOR")
  @CheckAbilities({ action: "update", subject: "Organization" })
  @Audit({ action: "organization.replace", entity: "Organization" })
  replace(
    @Param("id") id: string,
    @Body() dto: ReplaceOrganizationDto,
  ): Promise<SystemOrganization> {
    return this.organizations.replace(id, dto);
  }

  @Delete(":id")
  @Roles("SYSTEM_ADMINISTRATOR")
  @CheckAbilities({ action: "delete", subject: "Organization" })
  @Audit({ action: "organization.delete", entity: "Organization" })
  @HttpCode(204)
  async remove(@Param("id") id: string): Promise<void> {
    await this.organizations.remove(id);
  }
}
