import { Injectable } from "@nestjs/common";
import {
  BillingStatus,
  LegalForm,
  Organization,
  OrgPlan,
  OrgStatus,
  Prisma,
  TenantBranding,
  User,
} from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

export interface BrandingCreateInput {
  slug: string;
  organizationName: string;
  logoUrl: string | null;
  logoAltText: string;
  loginImageUrl: string;
  loginImageAlt: string;
  tagline: string;
  primaryColor: string;
  faviconUrl: string | null;
}

export interface CreateOrganizationInput {
  name: string;
  cui: string;
  legalForm: LegalForm;
  registrationNumber: string;
  address: string;
  city: string;
  county: string;
  contactEmail: string;
  contactPhone: string;
  website: string;
  subdomain: string;
  plan: OrgPlan;
  maxUsers: number;
  maxProperties: number;
  maxListingsPerProperty: number;
  status: OrgStatus;
  billingEmail: string;
  renewalDate: Date;
  billingStatus: BillingStatus;
  internalNotes: string;
  branding: BrandingCreateInput;
}

/**
 * PATCH-safe field set. `currentUserCount` is intentionally absent — see
 * "Resolved Ambiguities" #6 in the plan: it must never be written by this module.
 */
export interface UpdateOrganizationInput {
  name?: string;
  address?: string;
  city?: string;
  county?: string;
  contactEmail?: string;
  contactPhone?: string;
  website?: string;
  plan?: OrgPlan;
  maxUsers?: number;
  maxProperties?: number;
  maxListingsPerProperty?: number;
  status?: OrgStatus;
  billingStatus?: BillingStatus;
  billingEmail?: string;
  renewalDate?: Date;
  cui?: string;
  legalForm?: LegalForm;
  registrationNumber?: string;
  subdomain?: string;
  internalNotes?: string;
}

export type ReplaceOrganizationInput = CreateOrganizationInput;

@Injectable()
export class OrganizationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAllActive(): Promise<Organization[]> {
    return this.prisma.organization.findMany({
      where: { deletedAt: null },
      orderBy: { created_at: "desc" },
    });
  }

  findActiveById(id: string): Promise<Organization | null> {
    return this.prisma.organization.findFirst({
      where: { id, deletedAt: null },
    });
  }

  async countOwnersByOrg(organizationIds: string[]): Promise<Map<string, number>> {
    if (organizationIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.user.groupBy({
      by: ["organization_id"],
      where: { organization_id: { in: organizationIds }, role: "OWNER" },
      _count: { _all: true },
    });
    const map = new Map<string, number>();
    for (const row of rows) {
      if (row.organization_id) {
        map.set(row.organization_id, row._count._all);
      }
    }
    return map;
  }

  async findSuperUsersByOrg(organizationIds: string[]): Promise<Map<string, User>> {
    if (organizationIds.length === 0) {
      return new Map();
    }
    const admins = await this.prisma.user.findMany({
      where: { organization_id: { in: organizationIds }, role: "ORG_ADMIN" },
      orderBy: { created_at: "asc" },
    });
    const map = new Map<string, User>();
    for (const admin of admins) {
      if (admin.organization_id && !map.has(admin.organization_id)) {
        map.set(admin.organization_id, admin);
      }
    }
    return map;
  }

  async findBrandingsByOrg(organizationIds: string[]): Promise<Map<string, TenantBranding>> {
    if (organizationIds.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.tenantBranding.findMany({
      where: { organization_id: { in: organizationIds } },
    });
    return new Map(rows.map((row) => [row.organization_id, row]));
  }

  create(input: CreateOrganizationInput): Promise<Organization> {
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const org = await tx.organization.create({
        data: {
          name: input.name,
          cui: input.cui,
          legalForm: input.legalForm,
          registrationNumber: input.registrationNumber,
          address: input.address,
          city: input.city,
          county: input.county,
          contactEmail: input.contactEmail,
          contactPhone: input.contactPhone,
          website: input.website,
          subdomain: input.subdomain,
          plan: input.plan,
          maxUsers: input.maxUsers,
          currentUserCount: 0,
          maxProperties: input.maxProperties,
          maxListingsPerProperty: input.maxListingsPerProperty,
          status: input.status,
          billingEmail: input.billingEmail,
          renewalDate: input.renewalDate,
          billingStatus: input.billingStatus,
          internalNotes: input.internalNotes,
        },
      });
      await tx.tenantBranding.create({
        data: { organization_id: org.id, ...input.branding },
      });
      return org;
    });
  }

  update(id: string, data: UpdateOrganizationInput): Promise<Organization> {
    return this.prisma.organization.update({ where: { id }, data });
  }

  replace(id: string, input: ReplaceOrganizationInput): Promise<Organization> {
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      const flat = {
        name: input.name,
        cui: input.cui,
        legalForm: input.legalForm,
        registrationNumber: input.registrationNumber,
        address: input.address,
        city: input.city,
        county: input.county,
        contactEmail: input.contactEmail,
        contactPhone: input.contactPhone,
        website: input.website,
        subdomain: input.subdomain,
        plan: input.plan,
        maxUsers: input.maxUsers,
        maxProperties: input.maxProperties,
        maxListingsPerProperty: input.maxListingsPerProperty,
        status: input.status,
        billingEmail: input.billingEmail,
        renewalDate: input.renewalDate,
        billingStatus: input.billingStatus,
        internalNotes: input.internalNotes,
      };
      const org = await tx.organization.upsert({
        where: { id },
        update: flat,
        create: { id, ...flat, currentUserCount: 0 },
      });
      await tx.tenantBranding.upsert({
        where: { organization_id: org.id },
        update: input.branding,
        create: { organization_id: org.id, ...input.branding },
      });
      return org;
    });
  }

  async softDelete(id: string): Promise<void> {
    await this.prisma.organization.update({ where: { id }, data: { deletedAt: new Date() } });
  }
}
