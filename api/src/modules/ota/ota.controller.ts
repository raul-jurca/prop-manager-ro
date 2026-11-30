import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseEnumPipe,
  Post,
} from "@nestjs/common";
import { OtaPlatform, OtaSync, Role } from "@prisma/client";
import { CheckAbilities } from "../../common/decorators/check-abilities.decorator";
import { OrganizationId } from "../../common/decorators/organization-id.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { Audit } from "../../common/interceptors/audit.interceptor";
import { ConnectOtaDto } from "./dto/connect-ota.dto";
import { ResyncOtaDto } from "./dto/resync-ota.dto";
import { OtaService } from "./ota.service";
import { OtaAdapterInfo, OtaChannelGroup } from "./ota.types";

@Controller("ota")
export class OtaController {
  constructor(private readonly ota: OtaService) {}

  @Get("channels")
  @Roles(Role.PUBLISHING_MANAGER)
  @CheckAbilities({ action: "read", subject: "OtaSync" })
  async channels(): Promise<{ data: OtaChannelGroup[] }> {
    return { data: await this.ota.getChannels() };
  }

  @Get("adapter")
  @Roles(Role.PUBLISHING_MANAGER)
  @CheckAbilities({ action: "read", subject: "OtaSync" })
  adapter(): { data: OtaAdapterInfo } {
    return { data: this.ota.getAdapterInfo() };
  }

  @Post("listings/:id/connect")
  @HttpCode(201)
  @Roles(Role.PUBLISHING_MANAGER)
  @CheckAbilities({ action: "manage", subject: "OtaSync" })
  @Audit({ action: "ota.connect", entity: "OtaSync" })
  async connect(
    @Param("id") listingId: string,
    @Body() dto: ConnectOtaDto,
    @OrganizationId() organizationId: string,
  ): Promise<{ data: OtaSync }> {
    return { data: await this.ota.connect(organizationId, listingId, dto) };
  }

  @Post("listings/:id/resync")
  @HttpCode(200)
  @Roles(Role.PUBLISHING_MANAGER)
  @CheckAbilities({ action: "manage", subject: "OtaSync" })
  @Audit({ action: "ota.resync", entity: "OtaSync" })
  async resync(
    @Param("id") listingId: string,
    @Body() dto: ResyncOtaDto,
    @OrganizationId() organizationId: string,
  ): Promise<{ data: OtaSync }> {
    return { data: await this.ota.resync(organizationId, listingId, dto.platform) };
  }

  @Delete("listings/:id/:platform")
  @HttpCode(204)
  @Roles(Role.PUBLISHING_MANAGER)
  @CheckAbilities({ action: "manage", subject: "OtaSync" })
  @Audit({ action: "ota.disconnect", entity: "OtaSync" })
  async disconnect(
    @Param("id") listingId: string,
    @Param("platform", new ParseEnumPipe(OtaPlatform)) platform: OtaPlatform,
  ): Promise<void> {
    await this.ota.disconnect(listingId, platform);
  }
}
