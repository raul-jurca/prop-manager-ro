import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Organization, Role } from "@prisma/client";
import { PaginationQueryDto } from "../../common/dto/pagination-query.dto";
import { AccessTokenPayload } from "../auth/auth.types";
import { CreateOrganizationDto } from "./dto/create-organization.dto";
import { ReplaceOrganizationDto } from "./dto/replace-organization.dto";
import { UpdateOrganizationDto } from "./dto/update-organization.dto";
import { ORG_ADMIN_LOCKED_FIELDS } from "./organizations.locked-fields";
import { toSystemOrganization } from "./organizations.mapper";
import {
  BrandingCreateInput,
  OrganizationsRepository,
  UpdateOrganizationInput,
} from "./organizations.repository";
import { PLAN_DEFAULT_MAX_USERS, SystemOrganization } from "./organizations.types";

const DEFAULT_LOGIN_IMAGE_URL =
  "https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=800&q=80";
const DEFAULT_LOGIN_IMAGE_ALT = "Property management";
const DEFAULT_TAGLINE = "Your properties, managed with excellence.";
const DEFAULT_PRIMARY_COLOR = "#4F46E5";

export type OrganizationsListResult =
  | SystemOrganization[]
  | { data: SystemOrganization[]; meta: { total: number; page: number; limit: number } };

@Injectable()
export class OrganizationsService {
  constructor(private readonly repo: OrganizationsRepository) {}

  /** api/CLAUDE.md §6 — enforced verbatim at the service layer, never in the controller. */
  assertNoLockedFieldViolations(role: Role, dto: Record<string, unknown>): void {
    if (role === "SYSTEM_ADMINISTRATOR") {
      return;
    }
    const present = Object.entries(dto)
      .filter(([, value]) => value !== undefined)
      .map(([key]) => key);
    const violations = present.filter((key) =>
      (ORG_ADMIN_LOCKED_FIELDS as readonly string[]).includes(key),
    );
    if (violations.length > 0) {
      throw new ForbiddenException({
        code: "LOCKED_FIELD",
        message: `Field(s) ${violations.join(", ")} cannot be modified by ORG_ADMIN.`,
        fields: violations,
      });
    }
  }

  async findAll(query: PaginationQueryDto): Promise<OrganizationsListResult> {
    const orgs = await this.repo.findAllActive();
    const views = await this.toViews(orgs);
    if (!query.wantsEnvelope) {
      return views;
    }
    const start = query.skip;
    return {
      data: views.slice(start, start + query.limitValue),
      meta: { total: views.length, page: query.pageValue, limit: query.limitValue },
    };
  }

  async findById(id: string, caller: AccessTokenPayload): Promise<SystemOrganization> {
    this.assertOwnOrgOrSysAdmin(id, caller);
    const org = await this.repo.findActiveById(id);
    if (!org) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "Organization not found." });
    }
    const [view] = await this.toViews([org]);
    return view;
  }

  async create(dto: CreateOrganizationDto): Promise<SystemOrganization> {
    const org = await this.repo.create({
      name: dto.name,
      cui: dto.cui,
      legalForm: dto.legalForm,
      registrationNumber: dto.registrationNumber,
      address: dto.address,
      city: dto.city,
      county: dto.county,
      contactEmail: dto.contactEmail,
      contactPhone: dto.contactPhone,
      website: dto.website,
      subdomain: dto.subdomain,
      plan: dto.plan,
      maxUsers: dto.maxUsers ?? PLAN_DEFAULT_MAX_USERS[dto.plan],
      maxProperties: dto.maxProperties ?? -1,
      maxListingsPerProperty: dto.maxListingsPerProperty ?? 50,
      status: dto.status ?? "PENDING",
      billingEmail: dto.billingEmail,
      renewalDate: new Date(dto.renewalDate),
      billingStatus: dto.billingStatus ?? "UP_TO_DATE",
      internalNotes: dto.internalNotes ?? "",
      branding: this.resolveBranding(dto.name, dto.subdomain, dto.branding),
    });
    const [view] = await this.toViews([org]);
    return view;
  }

  async update(
    id: string,
    dto: UpdateOrganizationDto,
    caller: AccessTokenPayload,
  ): Promise<SystemOrganization> {
    this.assertOwnOrgOrSysAdmin(id, caller);
    this.assertNoLockedFieldViolations(caller.role, dto as unknown as Record<string, unknown>);
    const existing = await this.repo.findActiveById(id);
    if (!existing) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "Organization not found." });
    }
    const updated = await this.repo.update(id, this.toUpdateInput(dto));
    const [view] = await this.toViews([updated]);
    return view;
  }

  async replace(id: string, dto: ReplaceOrganizationDto): Promise<SystemOrganization> {
    const updated = await this.repo.replace(id, {
      name: dto.name,
      cui: dto.cui,
      legalForm: dto.legalForm,
      registrationNumber: dto.registrationNumber,
      address: dto.address,
      city: dto.city,
      county: dto.county,
      contactEmail: dto.contactEmail,
      contactPhone: dto.contactPhone,
      website: dto.website,
      subdomain: dto.subdomain,
      plan: dto.plan,
      maxUsers: dto.maxUsers ?? PLAN_DEFAULT_MAX_USERS[dto.plan],
      maxProperties: dto.maxProperties ?? -1,
      maxListingsPerProperty: dto.maxListingsPerProperty ?? 50,
      status: dto.status ?? "PENDING",
      billingEmail: dto.billingEmail,
      renewalDate: new Date(dto.renewalDate),
      billingStatus: dto.billingStatus ?? "UP_TO_DATE",
      internalNotes: dto.internalNotes ?? "",
      branding: this.resolveBranding(dto.name, dto.subdomain, dto.branding),
    });
    const [view] = await this.toViews([updated]);
    return view;
  }

  async remove(id: string): Promise<void> {
    const existing = await this.repo.findActiveById(id);
    if (!existing) {
      throw new NotFoundException({ code: "NOT_FOUND", message: "Organization not found." });
    }
    await this.repo.softDelete(id);
  }

  private assertOwnOrgOrSysAdmin(id: string, caller: AccessTokenPayload): void {
    if (caller.role !== "SYSTEM_ADMINISTRATOR" && caller.organization_id !== id) {
      throw new ForbiddenException({
        code: "FORBIDDEN",
        message: "Cannot access another organization.",
      });
    }
  }

  /** dto.currentUserCount is deliberately never read here — see Resolved Ambiguities #6. */
  private toUpdateInput(dto: UpdateOrganizationDto): UpdateOrganizationInput {
    const input: UpdateOrganizationInput = {};
    if (dto.name !== undefined) input.name = dto.name;
    if (dto.address !== undefined) input.address = dto.address;
    if (dto.city !== undefined) input.city = dto.city;
    if (dto.county !== undefined) input.county = dto.county;
    if (dto.contactEmail !== undefined) input.contactEmail = dto.contactEmail;
    if (dto.contactPhone !== undefined) input.contactPhone = dto.contactPhone;
    if (dto.website !== undefined) input.website = dto.website;
    if (dto.plan !== undefined) input.plan = dto.plan;
    if (dto.maxUsers !== undefined) input.maxUsers = dto.maxUsers;
    if (dto.maxProperties !== undefined) input.maxProperties = dto.maxProperties;
    if (dto.maxListingsPerProperty !== undefined)
      input.maxListingsPerProperty = dto.maxListingsPerProperty;
    if (dto.status !== undefined) input.status = dto.status;
    if (dto.billingStatus !== undefined) input.billingStatus = dto.billingStatus;
    if (dto.billingEmail !== undefined) input.billingEmail = dto.billingEmail;
    if (dto.renewalDate !== undefined) input.renewalDate = new Date(dto.renewalDate);
    if (dto.cui !== undefined) input.cui = dto.cui;
    if (dto.legalForm !== undefined) input.legalForm = dto.legalForm;
    if (dto.registrationNumber !== undefined) input.registrationNumber = dto.registrationNumber;
    if (dto.subdomain !== undefined) input.subdomain = dto.subdomain;
    if (dto.internalNotes !== undefined) input.internalNotes = dto.internalNotes;
    return input;
  }

  private resolveBranding(
    name: string,
    subdomain: string,
    override?: {
      slug?: string;
      organizationName?: string;
      logoUrl?: string | null;
      logoAltText?: string;
      loginImageUrl?: string;
      loginImageAlt?: string;
      tagline?: string;
      primaryColor?: string;
      faviconUrl?: string | null;
    },
  ): BrandingCreateInput {
    return {
      slug: override?.slug ?? subdomain,
      organizationName: override?.organizationName ?? name,
      logoUrl: override?.logoUrl ?? null,
      logoAltText: override?.logoAltText ?? name,
      loginImageUrl: override?.loginImageUrl ?? DEFAULT_LOGIN_IMAGE_URL,
      loginImageAlt: override?.loginImageAlt ?? DEFAULT_LOGIN_IMAGE_ALT,
      tagline: override?.tagline ?? DEFAULT_TAGLINE,
      primaryColor: override?.primaryColor ?? DEFAULT_PRIMARY_COLOR,
      faviconUrl: override?.faviconUrl ?? null,
    };
  }

  private async toViews(orgs: Organization[]): Promise<SystemOrganization[]> {
    if (orgs.length === 0) {
      return [];
    }
    const ids = orgs.map((o) => o.id);
    const [ownerCounts, superUsers, brandings] = await Promise.all([
      this.repo.countOwnersByOrg(ids),
      this.repo.findSuperUsersByOrg(ids),
      this.repo.findBrandingsByOrg(ids),
    ]);
    return orgs.map((org) =>
      toSystemOrganization(org, {
        ownerCount: ownerCounts.get(org.id) ?? 0,
        superUser: superUsers.get(org.id) ?? null,
        branding: brandings.get(org.id) ?? {
          organization_id: org.id,
          slug: org.subdomain,
          organizationName: org.name,
          logoUrl: null,
          logoAltText: org.name,
          loginImageUrl: DEFAULT_LOGIN_IMAGE_URL,
          loginImageAlt: DEFAULT_LOGIN_IMAGE_ALT,
          tagline: DEFAULT_TAGLINE,
          primaryColor: DEFAULT_PRIMARY_COLOR,
          faviconUrl: null,
          created_at: org.created_at,
          updated_at: org.updated_at,
        },
      }),
    );
  }
}
