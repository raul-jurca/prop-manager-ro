import { Module } from "@nestjs/common";
import { FilesModule } from "../files/files.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { OtaModule } from "../ota/ota.module";
import { RealtimeModule } from "../realtime/realtime.module";
import { ListingsController } from "./listings.controller";
import { ListingsRepository } from "./listings.repository";
import { ListingsService } from "./listings.service";
import { ChecklistEvaluator } from "./state-machine/checklist.evaluator";
import { ListingStateMachineService } from "./state-machine/listing-state-machine.service";

@Module({
  imports: [RealtimeModule, NotificationsModule, OtaModule, FilesModule],
  controllers: [ListingsController],
  providers: [ListingsService, ListingsRepository, ListingStateMachineService, ChecklistEvaluator],
  exports: [ListingStateMachineService, ChecklistEvaluator],
})
export class ListingsModule {}
