import { Body, Controller, HttpCode, Post } from "@nestjs/common";
import { Role } from "@prisma/client";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import {
  OptionalOrganizationId,
  OrganizationId,
} from "../../common/decorators/organization-id.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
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

/**
 * Every org role except DEVELOPER. Per-kind authorization (listing edit policy, branding admin,
 * avatar self / admin) lives in FilesService — no `@CheckAbilities`: CASL has no `File` subject
 * and the subject depends on the body (api/CLAUDE.md §6 exception).
 */
const FILES_ROLES: Role[] = [
  Role.SYSTEM_ADMINISTRATOR,
  Role.ORG_ADMIN,
  Role.PUBLISHING_MANAGER,
  Role.AGENT,
  Role.OWNER,
];

@Controller("files")
@Roles(...FILES_ROLES)
export class FilesController {
  constructor(private readonly files: FilesService) {}

  /** The org is optional here: a sysadmin without one may upload their own (`_user`) avatar. */
  @Post("presign-upload")
  @HttpCode(200)
  presignUpload(
    @CurrentUser() user: AccessTokenPayload,
    @OptionalOrganizationId() organizationId: string | null,
    @Body() dto: PresignUploadDto,
  ): Promise<PresignUploadResponse> {
    return this.files.presignUpload(user, organizationId, dto);
  }

  /** `@OrganizationId()` only resolves the tenant (400 for a sysadmin without one). */
  @Post("presign-download")
  @HttpCode(200)
  @Audit({ action: "file.download", entity: "ListingDocument" })
  presignDownload(
    @CurrentUser() user: AccessTokenPayload,
    @OrganizationId() _organizationId: string,
    @Body() dto: PresignDownloadDto,
  ): Promise<PresignDownloadResponse> {
    return this.files.presignDownload(user, dto);
  }

  @Post("commit")
  @HttpCode(201)
  @Audit({ action: "file.commit", entity: "File" })
  commit(
    @CurrentUser() user: AccessTokenPayload,
    @OptionalOrganizationId() organizationId: string | null,
    @Body() dto: CommitDto,
  ): Promise<CommitResponse> {
    return this.files.commit(user, organizationId, dto);
  }
}
