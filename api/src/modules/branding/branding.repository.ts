import { Injectable } from "@nestjs/common";
import type { Prisma, TenantBranding } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

@Injectable()
export class BrandingRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByOrgId(organizationId: string): Promise<TenantBranding | null> {
    return this.prisma.tenant.tenantBranding.findFirst({
      where: { organization_id: organizationId },
    });
  }

  /**
   * Public lookup by slug — uses the base (non-tenant-guarded) client since
   * this is also called from the unauthenticated `by-slug` route, which has
   * no tenant context. `slug` is a global unique constraint, so this is safe.
   */
  findBySlug(slug: string): Promise<TenantBranding | null> {
    return this.prisma.tenantBranding.findUnique({ where: { slug } });
  }

  async updateByOrgId(
    organizationId: string,
    data: Prisma.TenantBrandingUpdateInput,
  ): Promise<TenantBranding | null> {
    const result = await this.prisma.tenant.tenantBranding.updateMany({
      where: { organization_id: organizationId },
      data,
    });
    if (result.count === 0) {
      return null;
    }
    return this.findByOrgId(organizationId);
  }
}
