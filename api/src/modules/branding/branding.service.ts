import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Role } from "@prisma/client";
import { AccessTokenPayload } from "../auth/auth.types";
import { BrandingRepository } from "./branding.repository";
import {
  DEFAULT_BRANDING,
  TenantBrandingResponse,
  toTenantBrandingResponse,
} from "./branding.types";
import { UpdateBrandingDto } from "./dto/update-branding.dto";

@Injectable()
export class BrandingService {
  constructor(private readonly repository: BrandingRepository) {}

  async getByOrgId(
    organizationId: string,
    caller: AccessTokenPayload,
  ): Promise<TenantBrandingResponse> {
    this.assertAccess(organizationId, caller);
    const row = await this.repository.findByOrgId(organizationId);
    if (!row) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: "Branding not found for this organization.",
      });
    }
    return toTenantBrandingResponse(row);
  }

  async updateByOrgId(
    organizationId: string,
    dto: UpdateBrandingDto,
    caller: AccessTokenPayload,
  ): Promise<TenantBrandingResponse> {
    this.assertAccess(organizationId, caller);

    if (dto.slug) {
      const existing = await this.repository.findBySlug(dto.slug);
      if (existing && existing.organization_id !== organizationId) {
        throw new ConflictException({
          code: "CONFLICT",
          message: "That slug is already in use by another organization.",
        });
      }
    }

    const updated = await this.repository.updateByOrgId(organizationId, dto);
    if (!updated) {
      throw new NotFoundException({
        code: "NOT_FOUND",
        message: "Branding not found for this organization.",
      });
    }
    return toTenantBrandingResponse(updated);
  }

  async getBySlug(slug: string): Promise<TenantBrandingResponse> {
    const row = await this.repository.findBySlug(slug);
    if (!row) {
      return DEFAULT_BRANDING;
    }
    return toTenantBrandingResponse(row);
  }

  /** Only SYSTEM_ADMINISTRATOR may read/patch a branding row outside their own org. */
  private assertAccess(organizationId: string, caller: AccessTokenPayload): void {
    if (caller.role === Role.SYSTEM_ADMINISTRATOR) {
      return;
    }
    if (caller.organization_id !== organizationId) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "You may only access branding for your own organization.",
      });
    }
  }
}
