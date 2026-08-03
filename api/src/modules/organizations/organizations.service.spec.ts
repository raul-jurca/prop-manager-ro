import { ForbiddenException, NotFoundException } from "@nestjs/common";
import { AccessTokenPayload } from "../auth/auth.types";
import { ORG_ADMIN_LOCKED_FIELDS } from "./organizations.locked-fields";
import { OrganizationsRepository } from "./organizations.repository";
import { OrganizationsService } from "./organizations.service";

function repoMock() {
  return {
    findAllActive: jest.fn(),
    findActiveById: jest.fn(),
    countOwnersByOrg: jest.fn(),
    findSuperUsersByOrg: jest.fn(),
    findBrandingsByOrg: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    replace: jest.fn(),
    softDelete: jest.fn(),
  };
}

function caller(overrides: Partial<AccessTokenPayload> = {}): AccessTokenPayload {
  return {
    sub: "u1",
    email: "a@b.ro",
    role: "ORG_ADMIN",
    organization_id: "org1",
    sid: "s1",
    type: "access",
    iat: 0,
    exp: 0,
    ...overrides,
  };
}

const SAMPLE_VALUES: Record<string, unknown> = {
  plan: "Pro",
  maxUsers: 500,
  maxProperties: 10,
  maxListingsPerProperty: 20,
  status: "SUSPENDED",
  billingStatus: "OVERDUE",
  billingEmail: "new@b.ro",
  renewalDate: "2027-01-01",
  cui: "RO9999",
  legalForm: "SA",
  registrationNumber: "J9/9/2020",
  subdomain: "new-subdomain",
  internalNotes: "note",
  currentUserCount: 42,
};

describe("OrganizationsService", () => {
  let repo: ReturnType<typeof repoMock>;
  let service: OrganizationsService;

  beforeEach(() => {
    repo = repoMock();
    service = new OrganizationsService(repo as unknown as OrganizationsRepository);
    repo.countOwnersByOrg.mockResolvedValue(new Map());
    repo.findSuperUsersByOrg.mockResolvedValue(new Map());
    repo.findBrandingsByOrg.mockResolvedValue(new Map());
  });

  describe("assertNoLockedFieldViolations", () => {
    it.each(ORG_ADMIN_LOCKED_FIELDS)("rejects ORG_ADMIN patching %s", (field) => {
      const dto = { [field]: SAMPLE_VALUES[field] };
      expect(() => service.assertNoLockedFieldViolations("ORG_ADMIN", dto)).toThrow(
        ForbiddenException,
      );
    });

    it.each(ORG_ADMIN_LOCKED_FIELDS)("allows SYSTEM_ADMINISTRATOR to patch %s", (field) => {
      const dto = { [field]: SAMPLE_VALUES[field] };
      expect(() =>
        service.assertNoLockedFieldViolations("SYSTEM_ADMINISTRATOR", dto),
      ).not.toThrow();
    });

    it("allows ORG_ADMIN to patch unlocked fields", () => {
      const dto = { name: "New name", contactEmail: "x@y.ro", address: "New street" };
      expect(() => service.assertNoLockedFieldViolations("ORG_ADMIN", dto)).not.toThrow();
    });

    it("throws with code LOCKED_FIELD and the offending field names", () => {
      try {
        service.assertNoLockedFieldViolations("ORG_ADMIN", { maxUsers: 1, plan: "Pro" });
        fail("expected ForbiddenException");
      } catch (e) {
        const response = (e as ForbiddenException).getResponse() as {
          code: string;
          fields: string[];
        };
        expect(response.code).toBe("LOCKED_FIELD");
        expect(response.fields).toEqual(["maxUsers", "plan"]);
      }
    });
  });

  describe("findById", () => {
    it("lets SYSTEM_ADMINISTRATOR read any organization", async () => {
      repo.findActiveById.mockResolvedValue({
        id: "orgX",
        renewalDate: new Date(),
        created_at: new Date(),
      });
      const result = await service.findById(
        "orgX",
        caller({ role: "SYSTEM_ADMINISTRATOR", organization_id: null }),
      );
      expect(result.id).toBe("orgX");
    });

    it("lets ORG_ADMIN read their own organization", async () => {
      repo.findActiveById.mockResolvedValue({
        id: "org1",
        renewalDate: new Date(),
        created_at: new Date(),
      });
      const result = await service.findById("org1", caller());
      expect(result.id).toBe("org1");
    });

    it("throws 403 when ORG_ADMIN reads another organization", async () => {
      await expect(service.findById("org2", caller())).rejects.toThrow(ForbiddenException);
      expect(repo.findActiveById).not.toHaveBeenCalled();
    });

    it("throws 404 when the organization does not exist", async () => {
      repo.findActiveById.mockResolvedValue(null);
      await expect(
        service.findById("org1", caller({ role: "SYSTEM_ADMINISTRATOR", organization_id: null })),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe("create", () => {
    it("defaults maxUsers from the plan when omitted", async () => {
      repo.create.mockResolvedValue({
        id: "org1",
        plan: "Enterprise",
        maxUsers: 1000,
        currentUserCount: 0,
        renewalDate: new Date(),
        created_at: new Date(),
      });
      await service.create({
        name: "N",
        cui: "C",
        legalForm: "SRL",
        registrationNumber: "R",
        address: "A",
        city: "Ci",
        county: "Co",
        contactEmail: "a@b.ro",
        contactPhone: "+40",
        website: "",
        subdomain: "s",
        plan: "Enterprise",
        billingEmail: "b@a.ro",
        renewalDate: "2026-01-01",
      } as never);
      expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ maxUsers: 1000 }));
    });

    it("respects an explicit maxUsers over the plan default", async () => {
      repo.create.mockResolvedValue({
        id: "org1",
        plan: "Basic",
        maxUsers: 42,
        currentUserCount: 0,
        renewalDate: new Date(),
        created_at: new Date(),
      });
      await service.create({
        name: "N",
        cui: "C",
        legalForm: "SRL",
        registrationNumber: "R",
        address: "A",
        city: "Ci",
        county: "Co",
        contactEmail: "a@b.ro",
        contactPhone: "+40",
        website: "",
        subdomain: "s",
        plan: "Basic",
        maxUsers: 42,
        billingEmail: "b@a.ro",
        renewalDate: "2026-01-01",
      } as never);
      expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ maxUsers: 42 }));
    });

    it("derives default branding from name/subdomain when branding is omitted", async () => {
      repo.create.mockResolvedValue({
        id: "org1",
        plan: "Basic",
        maxUsers: 100,
        currentUserCount: 0,
        renewalDate: new Date(),
        created_at: new Date(),
      });
      await service.create({
        name: "Acme SRL",
        cui: "C",
        legalForm: "SRL",
        registrationNumber: "R",
        address: "A",
        city: "Ci",
        county: "Co",
        contactEmail: "a@b.ro",
        contactPhone: "+40",
        website: "",
        subdomain: "acme",
        plan: "Basic",
        billingEmail: "b@a.ro",
        renewalDate: "2026-01-01",
      } as never);
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          branding: expect.objectContaining({
            slug: "acme",
            organizationName: "Acme SRL",
            primaryColor: "#4F46E5",
          }),
        }),
      );
    });
  });

  describe("update", () => {
    it("rejects ORG_ADMIN patching another organization", async () => {
      await expect(service.update("org2", { name: "x" }, caller())).rejects.toThrow(
        ForbiddenException,
      );
      expect(repo.update).not.toHaveBeenCalled();
    });

    it("rejects ORG_ADMIN patching a locked field on their own org", async () => {
      await expect(service.update("org1", { maxUsers: 999 }, caller())).rejects.toThrow(
        ForbiddenException,
      );
      expect(repo.update).not.toHaveBeenCalled();
    });

    it("lets ORG_ADMIN patch unlocked fields on their own org", async () => {
      repo.findActiveById.mockResolvedValue({ id: "org1" });
      repo.update.mockResolvedValue({
        id: "org1",
        renewalDate: new Date(),
        created_at: new Date(),
      });
      await service.update("org1", { name: "New name" }, caller());
      expect(repo.update).toHaveBeenCalledWith("org1", { name: "New name" });
    });

    it("never forwards currentUserCount even for SYSTEM_ADMINISTRATOR", async () => {
      repo.findActiveById.mockResolvedValue({ id: "org1" });
      repo.update.mockResolvedValue({
        id: "org1",
        renewalDate: new Date(),
        created_at: new Date(),
      });
      await service.update(
        "org1",
        { currentUserCount: 42, maxUsers: 200 },
        caller({ role: "SYSTEM_ADMINISTRATOR", organization_id: null }),
      );
      expect(repo.update).toHaveBeenCalledWith("org1", { maxUsers: 200 });
    });

    it("throws 404 when the organization does not exist", async () => {
      repo.findActiveById.mockResolvedValue(null);
      await expect(
        service.update(
          "org1",
          { name: "x" },
          caller({ role: "SYSTEM_ADMINISTRATOR", organization_id: null }),
        ),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe("remove", () => {
    it("soft-deletes via the repository", async () => {
      repo.findActiveById.mockResolvedValue({ id: "org1" });
      await service.remove("org1");
      expect(repo.softDelete).toHaveBeenCalledWith("org1");
    });

    it("throws 404 when the organization does not exist", async () => {
      repo.findActiveById.mockResolvedValue(null);
      await expect(service.remove("org1")).rejects.toThrow(NotFoundException);
    });
  });
});
