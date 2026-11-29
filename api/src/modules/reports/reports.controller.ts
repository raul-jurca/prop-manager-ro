import { Controller, Get, Query } from "@nestjs/common";
import { Role } from "@prisma/client";
import { CheckAbilities } from "../../common/decorators/check-abilities.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { OrganizationId } from "../../common/decorators/organization-id.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { AccessTokenPayload } from "../auth/auth.types";
import { ReportQueryDto } from "./dto/report-query.dto";
import { OccupancyReport, ReportsService, RevenueReport } from "./reports.service";

@Controller("reports")
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get("revenue")
  @Roles(Role.OWNER, Role.ORG_ADMIN, Role.SYSTEM_ADMINISTRATOR)
  @CheckAbilities({ action: "read", subject: "Report" })
  getRevenue(
    @CurrentUser() user: AccessTokenPayload,
    // Forces tenant-scope resolution: SYSTEM_ADMINISTRATOR must pass
    // ?organizationId= explicitly (throws 400 otherwise); everyone else
    // gets it from the JWT. The value itself is unused below because
    // ReportsRepository already scopes via this.prisma.tenant.* using the
    // same resolved organizationId from the AsyncLocalStorage tenant context.
    @OrganizationId() organizationId: string,
    @Query() query: ReportQueryDto,
  ): Promise<RevenueReport> {
    void organizationId;
    return this.reportsService.getRevenue(user, query);
  }

  @Get("occupancy")
  @Roles(Role.OWNER, Role.ORG_ADMIN, Role.SYSTEM_ADMINISTRATOR)
  @CheckAbilities({ action: "read", subject: "Report" })
  getOccupancy(
    @CurrentUser() user: AccessTokenPayload,
    @OrganizationId() organizationId: string,
    @Query() query: ReportQueryDto,
  ): Promise<OccupancyReport> {
    void organizationId;
    return this.reportsService.getOccupancy(user, query);
  }
}
