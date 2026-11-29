import { Module } from "@nestjs/common";
import { PrismaModule } from "../../prisma/prisma.module";
import { ListingsModule } from "../listings/listings.module";
import { ApprovalsController } from "./approvals.controller";
import { ApprovalsRepository } from "./approvals.repository";
import { ApprovalsService } from "./approvals.service";
import { NoopOtaPublishQueue, OTA_PUBLISH_QUEUE } from "./ota-publish-queue.interface";

@Module({
  // ListingsModule (plan 04) exports ListingStateMachineService — import it rather than
  // re-providing the service directly (which would miss its own dependencies).
  imports: [PrismaModule, ListingsModule],
  controllers: [ApprovalsController],
  providers: [
    ApprovalsService,
    ApprovalsRepository,
    // TODO(plan 13): once OtaModule exists, it registers its own BullMQ-backed provider for
    // OTA_PUBLISH_QUEUE; replace this no-op default (e.g. re-provide the token here pointing at
    // the OTA module's exported queue, or import OtaModule after ApprovalsModule).
    { provide: OTA_PUBLISH_QUEUE, useClass: NoopOtaPublishQueue },
  ],
})
export class ApprovalsModule {}
