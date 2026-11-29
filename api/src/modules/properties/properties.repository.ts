import { Injectable } from "@nestjs/common";
import { Prisma, Property } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

@Injectable()
export class PropertiesRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll(where: Prisma.PropertyWhereInput): Promise<Property[]> {
    return this.prisma.tenant.property.findMany({ where, orderBy: { created_at: "desc" } });
  }

  findById(id: string, extraWhere: Prisma.PropertyWhereInput = {}): Promise<Property | null> {
    return this.prisma.tenant.property.findFirst({ where: { id, ...extraWhere } });
  }

  create(data: Prisma.PropertyUncheckedCreateInput): Promise<Property> {
    return this.prisma.tenant.property.create({ data });
  }

  async updateById(
    id: string,
    extraWhere: Prisma.PropertyWhereInput,
    data: Prisma.PropertyUncheckedUpdateInput,
  ): Promise<Property | null> {
    const result = await this.prisma.tenant.property.updateMany({
      where: { id, ...extraWhere },
      data,
    });
    if (result.count === 0) {
      return null;
    }
    return this.findById(id);
  }

  /** User is not tenant-scoped by the Prisma extension (see plan 00's TENANT_SCOPED_MODELS), so
   * callers must check `organization_id` explicitly — used to validate `owner_id` on create/update. */
  findUserById(id: string): Promise<{ id: string; organization_id: string | null } | null> {
    return this.prisma.user.findUnique({
      where: { id },
      select: { id: true, organization_id: true },
    });
  }
}
