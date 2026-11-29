import { Module } from "@nestjs/common";
import { StorageService } from "../../common/services/storage.service";
import { FilesController } from "./files.controller";
import { FilesRepository } from "./files.repository";
import { FilesService } from "./files.service";

@Module({
  controllers: [FilesController],
  providers: [FilesService, FilesRepository, StorageService],
  exports: [StorageService],
})
export class FilesModule {}
