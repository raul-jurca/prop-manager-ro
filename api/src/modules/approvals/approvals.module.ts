import { Module } from "@nestjs/common";
import { PrismaModule } from "../../prisma/prisma.module";
import { ListingsModule } from "../listings/listings.module";
import { ApprovalsController } from "./approvals.controller";
import { ApprovalsRepository } from "./approvals.repository";
import { ApprovalsService } from "./approvals.service";

@Module({
  // ListingsModule (plan 04) exports ListingStateMachineService — import it rather than
  // re-providing the service directly (which would miss its own dependencies).
  imports: [PrismaModule, ListingsModule],
  controllers: [ApprovalsController],
  // The OTA push on publish happens inside the state machine (OTA_PUBLISH_QUEUE from OtaModule).
  providers: [ApprovalsService, ApprovalsRepository],
})
export class ApprovalsModule {}
