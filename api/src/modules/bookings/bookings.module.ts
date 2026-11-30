import { Module } from "@nestjs/common";
import { RealtimeModule } from "../realtime/realtime.module";
import { BookingsController } from "./bookings.controller";
import { BookingsRepository } from "./bookings.repository";
import { BookingsService } from "./bookings.service";

@Module({
  imports: [RealtimeModule],
  controllers: [BookingsController],
  providers: [BookingsService, BookingsRepository],
  // OtaModule imports it for the webhook booking import (BookingsModule must not import OtaModule).
  exports: [BookingsService],
})
export class BookingsModule {}
