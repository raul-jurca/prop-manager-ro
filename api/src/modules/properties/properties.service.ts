import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AccessTokenPayload } from "../auth/auth.types";
import { CreatePropertyDto } from "./dto/create-property.dto";
import { UpdatePropertyDto } from "./dto/update-property.dto";
import { PropertyResponse, toDbPropertyType, toPropertyResponse } from "./property.mapper";
import { PropertiesRepository } from "./properties.repository";

@Injectable()
export class PropertiesService {
  constructor(private readonly properties: PropertiesRepository) {}

  async findAll(user: AccessTokenPayload, organizationId: string): Promise<PropertyResponse[]> {
    const ownerScope: Prisma.PropertyWhereInput =
      user.role === "OWNER" ? { owner_id: user.sub } : {};
    const rows = await this.properties.findAll({ organization_id: organizationId, ...ownerScope });
    return rows.map(toPropertyResponse);
  }

  async findOne(organizationId: string, id: string): Promise<PropertyResponse> {
    const row = await this.properties.findById(id, { organization_id: organizationId });
    if (!row) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "Property not found." });
    }
    return toPropertyResponse(row);
  }

  async create(
    user: AccessTokenPayload,
    organizationId: string,
    dto: CreatePropertyDto,
  ): Promise<PropertyResponse> {
    if (user.role === "OWNER" && dto.owner_id !== user.sub) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "An owner may only create properties assigned to themselves.",
      });
    }
    await this.assertOwnerInOrganization(dto.owner_id, organizationId);

    const row = await this.properties.create({
      organization_id: organizationId,
      owner_id: dto.owner_id,
      name: dto.name,
      address: dto.address,
      city: dto.city,
      county: dto.county,
      status: "ONBOARDING",
      thumbnailUrl: "",
      propertyType: toDbPropertyType(dto.property_type),
      rooms: dto.rooms,
      bathrooms: dto.bathrooms,
      maxGuests: dto.max_guests,
      floorArea: dto.floor_area,
    });
    return toPropertyResponse(row);
  }

  async update(
    user: AccessTokenPayload,
    organizationId: string,
    id: string,
    dto: UpdatePropertyDto,
  ): Promise<PropertyResponse> {
    const ownerScope: Prisma.PropertyWhereInput =
      user.role === "OWNER" ? { owner_id: user.sub } : {};

    if (dto.owner_id !== undefined) {
      await this.assertOwnerInOrganization(dto.owner_id, organizationId);
    }

    const data: Prisma.PropertyUncheckedUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.address !== undefined) data.address = dto.address;
    if (dto.city !== undefined) data.city = dto.city;
    if (dto.county !== undefined) data.county = dto.county;
    if (dto.owner_id !== undefined) data.owner_id = dto.owner_id;
    if (dto.status !== undefined) data.status = dto.status;
    if (dto.thumbnail_url !== undefined) data.thumbnailUrl = dto.thumbnail_url;
    if (dto.property_type !== undefined) data.propertyType = toDbPropertyType(dto.property_type);
    if (dto.rooms !== undefined) data.rooms = dto.rooms;
    if (dto.bathrooms !== undefined) data.bathrooms = dto.bathrooms;
    if (dto.max_guests !== undefined) data.maxGuests = dto.max_guests;
    if (dto.floor_area !== undefined) data.floorArea = dto.floor_area;
    // organization_id is intentionally never applied — tenant reassignment is forbidden (Resolved
    // ambiguity #5 in the plan's Global Constraints).

    const row = await this.properties.updateById(
      id,
      { organization_id: organizationId, ...ownerScope },
      data,
    );
    if (!row) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "Property not found." });
    }
    return toPropertyResponse(row);
  }

  private async assertOwnerInOrganization(ownerId: string, organizationId: string): Promise<void> {
    const owner = await this.properties.findUserById(ownerId);
    if (!owner) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "Owner not found." });
    }
    if (owner.organization_id !== organizationId) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "owner_id must belong to the same organization.",
      });
    }
  }
}
