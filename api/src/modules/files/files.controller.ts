import { Body, Controller, HttpCode, Post } from "@nestjs/common";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { OrganizationId } from "../../common/decorators/organization-id.decorator";
import { Audit } from "../../common/interceptors/audit.interceptor";
import { AccessTokenPayload } from "../auth/auth.types";
import { CommitDto } from "./dto/commit.dto";
import { PresignDownloadDto } from "./dto/presign-download.dto";
import { PresignUploadDto } from "./dto/presign-upload.dto";
import {
  CommitResponse,
  FilesService,
  PresignDownloadResponse,
  PresignUploadResponse,
} from "./files.service";

@Controller("files")
export class FilesController {
  constructor(private readonly files: FilesService) {}

  @Post("presign-upload")
  @HttpCode(200)
  presignUpload(
    @CurrentUser() user: AccessTokenPayload,
    @OrganizationId() organizationId: string,
    @Body() dto: PresignUploadDto,
  ): Promise<PresignUploadResponse> {
    return this.files.presignUpload(user, organizationId, dto);
  }

  @Post("presign-download")
  @HttpCode(200)
  presignDownload(
    @OrganizationId() organizationId: string,
    @Body() dto: PresignDownloadDto,
  ): Promise<PresignDownloadResponse> {
    return this.files.presignDownload(organizationId, dto);
  }

  @Post("commit")
  @HttpCode(201)
  @Audit({ action: "file.commit", entity: "File" })
  commit(
    @CurrentUser() user: AccessTokenPayload,
    @OrganizationId() organizationId: string,
    @Body() dto: CommitDto,
  ): Promise<CommitResponse> {
    return this.files.commit(user, organizationId, dto);
  }
}
