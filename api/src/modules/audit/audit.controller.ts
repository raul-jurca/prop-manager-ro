import { Controller, Get, Param, Query } from "@nestjs/common";
import { Role } from "@prisma/client";
import { CheckAbilities } from "../../common/decorators/check-abilities.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { AccessTokenPayload } from "../auth/auth.types";
import { AuditLogRow } from "./audit.repository";
import { AuditLogListResult, AuditService } from "./audit.service";
import { AuditQueryDto } from "./dto/audit-query.dto";

@Controller("audit")
@Roles(Role.SYSTEM_ADMINISTRATOR, Role.ORG_ADMIN)
@CheckAbilities({ action: "read", subject: "AuditLog" })
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  findAll(
    @CurrentUser() user: AccessTokenPayload,
    @Query() query: AuditQueryDto,
  ): Promise<AuditLogListResult> {
    return this.auditService.findAll(user, query);
  }

  @Get(":id")
  async findOne(
    @CurrentUser() user: AccessTokenPayload,
    @Param("id") id: string,
  ): Promise<{ data: AuditLogRow }> {
    const data = await this.auditService.findOne(user, id);
    return { data };
  }
}
