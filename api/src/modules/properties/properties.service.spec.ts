import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { Property } from "@prisma/client";
import { AccessTokenPayload } from "../auth/auth.types";
import { CreatePropertyDto } from "./dto/create-property.dto";
import { UpdatePropertyDto } from "./dto/update-property.dto";
import { PropertiesRepository } from "./properties.repository";
import { PropertiesService } from "./properties.service";

function user(role: AccessTokenPayload["role"], sub = "user-1"): AccessTokenPayload {
  return {
    sub,
    email: "u@test.ro",
    role,
    organization_id: role === "SYSTEM_ADMINISTRATOR" ? null : "org-1",
    sid: "sid-1",
    type: "access",
    iat: 0,
    exp: 0,
  };
}

function dbProperty(overrides: Partial<Property> = {}): Property {
  return {
    id: "prop-1",
    organization_id: "org-1",
    owner_id: "user-1",
    name: "Vila Oana",
    address: "Str. Exemplu 1",
    city: "Brasov",
    county: "Brasov",
    status: "ONBOARDING",
    thumbnailUrl: "",
    propertyType: "Vila",
    rooms: null,
    bathrooms: null,
    maxGuests: null,
    floorArea: null,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  } as Property;
}

describe("PropertiesService", () => {
  let repo: jest.Mocked<PropertiesRepository>;
  let service: PropertiesService;

  beforeEach(() => {
    repo = {
      findAll: jest.fn(),
      findById: jest.fn(),
      create: jest.fn(),
      updateById: jest.fn(),
      findUserById: jest.fn(),
    } as unknown as jest.Mocked<PropertiesRepository>;
    service = new PropertiesService(repo);
  });

  describe("findAll", () => {
    it("adds an owner_id filter for OWNER", async () => {
      repo.findAll.mockResolvedValue([]);
      await service.findAll(user("OWNER"), "org-1");
      expect(repo.findAll).toHaveBeenCalledWith({ organization_id: "org-1", owner_id: "user-1" });
    });

    it("does not filter by owner for ORG_ADMIN/AGENT", async () => {
      repo.findAll.mockResolvedValue([]);
      await service.findAll(user("AGENT"), "org-1");
      expect(repo.findAll).toHaveBeenCalledWith({ organization_id: "org-1" });
    });
  });

  describe("findOne", () => {
    it("throws NotFoundException when the tenant-scoped lookup misses", async () => {
      repo.findById.mockResolvedValue(null);
      await expect(service.findOne("org-1", "missing")).rejects.toThrow(NotFoundException);
    });

    it("maps the row to the wire shape", async () => {
      repo.findById.mockResolvedValue(dbProperty());
      const result = await service.findOne("org-1", "prop-1");
      expect(result.property_type).toBe("Vilă");
    });
  });

  describe("create", () => {
    const dto: CreatePropertyDto = Object.assign(new CreatePropertyDto(), {
      name: "Vila Oana",
      address: "Str. Exemplu 1",
      city: "Brasov",
      county: "Brasov",
      owner_id: "user-1",
      property_type: "Vilă",
    });

    it("rejects an OWNER assigning a different owner_id", async () => {
      await expect(
        service.create(user("OWNER", "user-1"), "org-1", { ...dto, owner_id: "someone-else" }),
      ).rejects.toThrow(ForbiddenException);
      expect(repo.create).not.toHaveBeenCalled();
    });

    it("rejects when owner_id does not resolve to a user", async () => {
      repo.findUserById.mockResolvedValue(null);
      await expect(service.create(user("ORG_ADMIN"), "org-1", dto)).rejects.toThrow(
        NotFoundException,
      );
    });

    it("rejects when owner_id belongs to a different organization", async () => {
      repo.findUserById.mockResolvedValue({ id: "user-1", organization_id: "org-2" });
      await expect(service.create(user("ORG_ADMIN"), "org-1", dto)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it("seeds status ONBOARDING, an empty thumbnail_url, and maps property_type to the DB enum", async () => {
      repo.findUserById.mockResolvedValue({ id: "user-1", organization_id: "org-1" });
      repo.create.mockResolvedValue(dbProperty());
      await service.create(user("ORG_ADMIN"), "org-1", dto);
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          organization_id: "org-1",
          owner_id: "user-1",
          status: "ONBOARDING",
          thumbnailUrl: "",
          propertyType: "Vila",
        }),
      );
    });
  });

  describe("update", () => {
    it("scopes the update to owner_id when the caller is OWNER", async () => {
      repo.updateById.mockResolvedValue(dbProperty());
      await service.update(user("OWNER", "user-1"), "org-1", "prop-1", {
        rooms: 2,
      } as UpdatePropertyDto);
      expect(repo.updateById).toHaveBeenCalledWith(
        "prop-1",
        { organization_id: "org-1", owner_id: "user-1" },
        { rooms: 2 },
      );
    });

    it("never writes organization_id even if present in the DTO", async () => {
      repo.updateById.mockResolvedValue(dbProperty());
      await service.update(user("ORG_ADMIN"), "org-1", "prop-1", {
        name: "New name",
        organization_id: "org-evil",
      } as UpdatePropertyDto);
      const [, , data] = repo.updateById.mock.calls[0];
      expect(data).not.toHaveProperty("organization_id");
    });

    it("throws NotFoundException when no row matched (wrong tenant or not owned)", async () => {
      repo.updateById.mockResolvedValue(null);
      await expect(
        service.update(user("OWNER", "user-1"), "org-1", "prop-1", {} as UpdatePropertyDto),
      ).rejects.toThrow(NotFoundException);
    });
  });
});
