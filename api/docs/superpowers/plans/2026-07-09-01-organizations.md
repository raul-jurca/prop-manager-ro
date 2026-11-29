# Organizations Module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement `/api/organizations/*` — System-Admin CRUD over tenant organizations plus Org-Admin read/patch of their own organization, with `ORG_ADMIN_LOCKED_FIELDS` enforced verbatim at the service layer and responses shaped exactly as the frontend's `SystemOrganization` type.

**Architecture:** `Organization` is a platform-level model (no `organization_id` column, no tenant filter) so the repository always uses the base `PrismaService` client directly — never `this.prisma.tenant`. A thin controller (`@Roles` + `@CheckAbilities`, default-deny) delegates to `OrganizationsService`, which (a) enforces the "Org Admin may only touch their own org" rule, (b) enforces `ORG_ADMIN_LOCKED_FIELDS` before any patch reaches the repository, and (c) assembles the wire response by joining the `Organization` row with three derived pieces of data the frontend expects embedded on every organization: `totalOwners` (live count), `superUser` (earliest `ORG_ADMIN` in the org), and `branding` (the org's `TenantBranding` row, defaulted if absent). `OrganizationsRepository` holds all raw Prisma calls.

**Tech Stack:** NestJS 11, Prisma 6, class-validator, Jest (+ Supertest for e2e).

## Global Constraints

- Global route prefix `/api` (controller path `organizations` ⇒ `/api/organizations`).
- `Organization` carries **no** `organization_id` column and is **not** tenant-scoped — the repository uses `this.prisma.organization`/`this.prisma.user`/`this.prisma.tenantBranding` directly (the base client), never `this.prisma.tenant`. The "use `findFirst`/`updateMany`/`deleteMany` instead of `findUnique`/`update`/`delete`" rule is specific to tenant-scoped models going through the Prisma tenant extension — it does **not** apply here; standard `findUnique`/`update`/`upsert` by `id` are correct and used throughout this module.
- Collection getter `GET /api/organizations` stays a **raw array** by default (§9 deviation list); opt into the paginated envelope `{ data, meta }` only with `?envelope=1`, via the existing `PaginationQueryDto`.
- Every mutating handler carries `@Audit({ action, entity: "Organization" })` so the global `AuditInterceptor` writes the `AuditLog` row.
- Apply BOTH `@Roles(...)` and `@CheckAbilities({ action, subject: "Organization" })` on every handler (default-deny). `@Roles` is the primary gate for the sysadmin-only routes (`POST`/`PUT`/`DELETE`, and the sysadmin-only `GET /`) since CASL grants `ORG_ADMIN` a blanket `manage Organization` ability (per the foundation `CaslAbilityFactory`) that does not itself distinguish "own org" from "any org."
- `ORG_ADMIN_LOCKED_FIELDS` (api/CLAUDE.md §6) is reproduced **verbatim** and enforced in `OrganizationsService`, never in the controller.
- No `any` — use `unknown` + narrowing. All DTOs use `class-validator`; the global `ValidationPipe` runs `whitelist: true, forbidNonWhitelisted: true, transform: true`.
- Enum string values (`OrgPlan`, `OrgStatus`, `LegalForm`, `BillingStatus`) match `api/CLAUDE.md` §2 verbatim — reuse the Prisma-generated types directly, do not redeclare them.
- DB changes only via `prisma migrate dev`. Multi-row mutations (`Organization` + `TenantBranding`) wrapped in `prisma.$transaction`.

---

## Resolved Ambiguities

1. **Soft delete has no dedicated schema column.** `api/CLAUDE.md` §2's `Organization` model (as carried into the foundation plan's schema) has no `deletedAt`/`deletedAt`-style column, but §3 says `DELETE` should be "soft delete preferred, cascades branding." Task 1 below adds `Organization.deletedAt DateTime?` via its own migration (additive, does not touch the foundation plan's files). All read paths filter `deletedAt: null`. Because nothing is physically deleted, "cascades branding" is superseded — the `TenantBranding` row simply stays attached to the (now soft-deleted) org.
2. **`totalUsers`** on `SystemOrganization` is always equal to `Organization.currentUserCount` — the frontend mock (`mock-system-organizations.ts`) keeps these two fields in lockstep in `incrementOrgUserCount`/`decrementOrgUserCount`. This module surfaces `currentUserCount` under both keys; it never computes `totalUsers` independently.
3. **`totalOwners`** is not stored anywhere in the schema. It is computed live via `User.groupBy({ by: ["organization_id"], where: { role: "OWNER" } })` at read time, batched across all organizations in one query (no N+1).
4. **`superUser`** has no explicit flag in the schema either. It is derived as the organization's **earliest-created `ORG_ADMIN` user** (`orderBy: { created_at: "asc" }`, first match), or `null` if the org has no `ORG_ADMIN` yet — mirroring the "awaiting Super User assignment" case already present in the frontend mock data.
5. **`branding`** is embedded on every `SystemOrganization` response. `POST`/`PUT` accept an optional nested `branding` override (`BrandingInputDto`) merged over the same sensible defaults the frontend mock uses (`baseBranding()` in `mock-system-organizations.ts`) — a default `TenantBranding` row is always created in the same transaction as the org, so `branding` is never `null` on read. **`PATCH /api/organizations/:id` never touches branding** — branding fields are exclusively editable via `PATCH /api/branding/:orgId` (module 07), consistent with §6 ("Org Admin MAY update ... the entire TenantBranding record via `/api/branding/:orgId`").
6. **`currentUserCount`** is both accepted in `UpdateOrganizationDto` and listed in `ORG_ADMIN_LOCKED_FIELDS` (reproduced verbatim, so `ORG_ADMIN` gets the same `403 LOCKED_FIELD` as any other locked field) **and** structurally excluded from the repository-facing `UpdateOrganizationInput` type. This means even a `SYSTEM_ADMINISTRATOR` PATCH that includes it passes the authorization check but the value is never forwarded to Prisma — honoring "denormalized, never settable" (§2 comment) while keeping the 14-field locked-list check uniform and literally testable for every field, per this plan's brief.
7. **`maxUsers` plan defaults** (`Basic=100`, `Pro=300`, `Enterprise=1000`) apply only when `maxUsers` is omitted from the `POST` body; an explicit value is always respected.
8. **No live frontend consumer yet.** `grep` across `../ui/src` shows only `organizationsService.getAll`/`getById` are referenced by `use-organizations.ts`; `create`/`update`/`upsert`/`delete` have no calling UI page yet. This plan still implements the full contract from `api/CLAUDE.md` §3 exactly (future-proofing), using `CreateOrganizationDto = Omit<SystemOrganization, "id" | "createdAt">` (from `../ui/src/types/organization.types.ts`) as the shape source. Fields on that frontend type which are purely derived (`totalUsers`, `totalOwners`, `superUser`) and the always-zero `currentUserCount` are accepted-but-ignored in `CreateOrganizationDto` (kept, `@IsOptional()`, so a client that naively sends the full TS shape does not get a spurious `400` from `forbidNonWhitelisted`), never persisted.
9. **No `CommonModule` is introduced.** Authorization for this module is enforced entirely by the already-global `RolesGuard`/`AbilityGuard` (registered in `AppModule` by the foundation plan, Task 10) plus this module's own `OrganizationsService.assertNoLockedFieldViolations`. `CaslAbilityFactory` does not need to be injected into `OrganizationsModule`'s own providers.
10. **`PUT /:id` (full replace)** mirrors the frontend's `organizationsService.upsert` — genuine upsert semantics (create-if-missing at the client-supplied `:id`, update otherwise), sysadmin only, so no locked-field concern. `ReplaceOrganizationDto extends CreateOrganizationDto` (same shape, reused rather than duplicated).

---

## File Structure

```
api/
├── prisma/
│   ├── schema.prisma                                          # Task 1 (modify: + Organization.deletedAt)
│   └── migrations/                                            # Task 1 (generated)
├── src/
│   ├── app.module.ts                                          # Task 8 (modify: import OrganizationsModule)
│   └── modules/
│       └── organizations/
│           ├── organizations.types.ts                        # Task 2 (create)
│           ├── organizations.mapper.ts                        # Task 2 (create)
│           ├── organizations.mapper.spec.ts                   # Task 2 (create)
│           ├── organizations.locked-fields.ts                 # Task 3 (create)
│           ├── organizations.locked-fields.spec.ts             # Task 3 (create)
│           ├── dto/
│           │   ├── branding-input.dto.ts                      # Task 4 (create)
│           │   ├── create-organization.dto.ts                  # Task 4 (create)
│           │   ├── create-organization.dto.spec.ts             # Task 4 (create)
│           │   ├── update-organization.dto.ts                  # Task 4 (create)
│           │   └── replace-organization.dto.ts                 # Task 4 (create)
│           ├── organizations.repository.ts                     # Task 5 (create)
│           ├── organizations.repository.spec.ts                # Task 5 (create)
│           ├── organizations.service.ts                        # Task 6 (create)
│           ├── organizations.service.spec.ts                   # Task 6 (create)
│           ├── organizations.controller.ts                     # Task 7 (create)
│           └── organizations.module.ts                         # Task 8 (create)
└── test/
    └── organizations.e2e-spec.ts                                # Task 9 (create)
```

---

## Task 1: `Organization.deletedAt` soft-delete column + migration

**Prerequisite:** plan `2026-07-09-00-foundation-shared-infra.md` has already been executed — the full schema (all models from `api/CLAUDE.md` §2) exists in `prisma/schema.prisma`, migrated, and the Docker Postgres container is running (`npm run db:up`).

**Files:**
- Modify: `api/prisma/schema.prisma`
- Create: `api/prisma/migrations/<timestamp>_organization_soft_delete/` (generated)

**Interfaces:**
- Produces: `Organization.deletedAt: DateTime | null`, used by every read/query in this module to exclude soft-deleted orgs.

- [ ] **Step 1: Add the column**

In `api/prisma/schema.prisma`, inside `model Organization { ... }`, add `deletedAt` immediately after `internalNotes` and before `created_at`:

```prisma
model Organization {
  // ...existing fields from the foundation plan unchanged...
  internalNotes          String        @default("")
  deletedAt              DateTime?

  created_at             DateTime      @default(now())
  updated_at              DateTime      @updatedAt
  // ...existing relations unchanged...
}
```

- [ ] **Step 2: Validate the schema**

Run: `npx prisma validate`
Expected: `The schema at prisma/schema.prisma is valid 🚀`

- [ ] **Step 3: Create and apply the migration**

Run: `npx prisma migrate dev --name organization_soft_delete`
Expected: creates `prisma/migrations/<ts>_organization_soft_delete/`, applies it, prints `Your database is now in sync with your schema.`, regenerates the client.

- [ ] **Step 4: Verify the client compiles**

Run: `npm run build`
Expected: build succeeds; `Organization` type now includes `deletedAt: Date | null`.

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations
git commit -m "feat(api): add Organization.deletedAt for soft delete"
```

---

## Task 2: Response types + mapper

**Files:**
- Create: `api/src/modules/organizations/organizations.types.ts`
- Create: `api/src/modules/organizations/organizations.mapper.ts`
- Test: `api/src/modules/organizations/organizations.mapper.spec.ts`

**Interfaces:**
- Consumes: Prisma `Organization`, `TenantBranding`, `User`, `OrgPlan`.
- Produces:
  - `SystemOrganization`, `SuperUserRef`, `TenantBrandingView` interfaces (exact wire shape, mirrors `../ui/src/data/mock-system-organizations.ts` → `SystemOrganization`).
  - `PLAN_DEFAULT_MAX_USERS: Record<OrgPlan, number>`.
  - `toDateOnly(date: Date): string` — `"YYYY-MM-DD"`.
  - `toSystemOrganization(org: Organization, derived: DerivedOrgData): SystemOrganization`.

- [ ] **Step 1: Write the failing test**

`api/src/modules/organizations/organizations.mapper.spec.ts`:
```ts
import type { Organization, TenantBranding, User } from "@prisma/client";
import { toDateOnly, toSystemOrganization } from "./organizations.mapper";

function org(overrides: Partial<Organization> = {}): Organization {
  return {
    id: "org1",
    name: "Test SRL",
    cui: "RO1",
    legalForm: "SRL",
    registrationNumber: "J1",
    address: "Str 1",
    city: "Cluj",
    county: "Cluj",
    contactEmail: "a@b.ro",
    contactPhone: "+40",
    website: "https://a.ro",
    subdomain: "test",
    plan: "Basic",
    maxUsers: 100,
    currentUserCount: 5,
    maxProperties: -1,
    maxListingsPerProperty: 50,
    status: "ACTIVE",
    billingEmail: "b@a.ro",
    renewalDate: new Date("2026-01-01T00:00:00.000Z"),
    billingStatus: "UP_TO_DATE",
    internalNotes: "",
    deletedAt: null,
    created_at: new Date("2024-01-05T10:00:00.000Z"),
    updated_at: new Date("2024-01-05T10:00:00.000Z"),
    ...overrides,
  } as Organization;
}

function branding(overrides: Partial<TenantBranding> = {}): TenantBranding {
  return {
    organization_id: "org1",
    slug: "test",
    organizationName: "Test SRL",
    logoUrl: null,
    logoAltText: "Test SRL",
    loginImageUrl: "https://img",
    loginImageAlt: "alt",
    tagline: "tag",
    primaryColor: "#4F46E5",
    faviconUrl: null,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides,
  } as TenantBranding;
}

function user(overrides: Partial<User> = {}): User {
  return {
    id: "u1",
    email: "admin@a.ro",
    passwordHash: "x",
    firstName: "Ana",
    lastName: "Pop",
    phone: null,
    avatarUrl: null,
    avatarInitials: "AP",
    role: "ORG_ADMIN",
    status: "ACTIVE",
    mfaMethod: "email",
    lastLoginAt: null,
    lastActivityAt: null,
    organization_id: "org1",
    created_at: new Date("2024-01-06T00:00:00.000Z"),
    updated_at: new Date(),
    ...overrides,
  } as User;
}

describe("organizations mapper", () => {
  it("formats a Date as YYYY-MM-DD", () => {
    expect(toDateOnly(new Date("2024-01-05T10:00:00.000Z"))).toBe("2024-01-05");
  });

  it("maps a full organization + derived data to SystemOrganization", () => {
    const view = toSystemOrganization(org(), {
      ownerCount: 3,
      superUser: user(),
      branding: branding(),
    });
    expect(view.id).toBe("org1");
    expect(view.createdAt).toBe("2024-01-05");
    expect(view.renewalDate).toBe("2026-01-01");
    expect(view.totalUsers).toBe(5);
    expect(view.totalOwners).toBe(3);
    expect(view.superUser).toEqual({
      id: "u1",
      firstName: "Ana",
      lastName: "Pop",
      email: "admin@a.ro",
      avatarInitials: "AP",
      assignedSince: "2024-01-06",
    });
    expect(view.branding).toEqual({
      organizationId: "org1",
      slug: "test",
      organizationName: "Test SRL",
      logoUrl: null,
      logoAltText: "Test SRL",
      loginImageUrl: "https://img",
      loginImageAlt: "alt",
      tagline: "tag",
      primaryColor: "#4F46E5",
      faviconUrl: null,
    });
  });

  it("maps a null superUser through", () => {
    const view = toSystemOrganization(org(), { ownerCount: 0, superUser: null, branding: branding() });
    expect(view.superUser).toBeNull();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- organizations.mapper`
Expected: FAIL — cannot find module `./organizations.mapper`.

- [ ] **Step 3: Write the types**

`api/src/modules/organizations/organizations.types.ts`:
```ts
import { BillingStatus, LegalForm, OrgPlan, OrgStatus } from "@prisma/client";

export interface SuperUserRef {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  avatarInitials: string;
  assignedSince: string; // ISO date, YYYY-MM-DD
}

export interface TenantBrandingView {
  organizationId: string;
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

/** Wire shape — mirrors `../ui/src/data/mock-system-organizations.ts` → `SystemOrganization` exactly. */
export interface SystemOrganization {
  id: string;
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
  currentUserCount: number;
  maxProperties: number;
  maxListingsPerProperty: number;
  status: OrgStatus;
  createdAt: string; // YYYY-MM-DD
  totalUsers: number;
  totalOwners: number;
  superUser: SuperUserRef | null;
  billingEmail: string;
  renewalDate: string; // YYYY-MM-DD
  billingStatus: BillingStatus;
  internalNotes: string;
  branding: TenantBrandingView;
}

export const PLAN_DEFAULT_MAX_USERS: Record<OrgPlan, number> = {
  Basic: 100,
  Pro: 300,
  Enterprise: 1000,
};
```

- [ ] **Step 4: Write the mapper**

`api/src/modules/organizations/organizations.mapper.ts`:
```ts
import type { Organization, TenantBranding, User } from "@prisma/client";
import { SuperUserRef, SystemOrganization, TenantBrandingView } from "./organizations.types";

export function toDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function toBrandingView(branding: TenantBranding): TenantBrandingView {
  return {
    organizationId: branding.organization_id,
    slug: branding.slug,
    organizationName: branding.organizationName,
    logoUrl: branding.logoUrl,
    logoAltText: branding.logoAltText,
    loginImageUrl: branding.loginImageUrl,
    loginImageAlt: branding.loginImageAlt,
    tagline: branding.tagline,
    primaryColor: branding.primaryColor,
    faviconUrl: branding.faviconUrl,
  };
}

export function toSuperUserRef(user: User): SuperUserRef {
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    avatarInitials: user.avatarInitials,
    assignedSince: toDateOnly(user.created_at),
  };
}

export interface DerivedOrgData {
  ownerCount: number;
  superUser: User | null;
  branding: TenantBranding;
}

export function toSystemOrganization(org: Organization, derived: DerivedOrgData): SystemOrganization {
  return {
    id: org.id,
    name: org.name,
    cui: org.cui,
    legalForm: org.legalForm,
    registrationNumber: org.registrationNumber,
    address: org.address,
    city: org.city,
    county: org.county,
    contactEmail: org.contactEmail,
    contactPhone: org.contactPhone,
    website: org.website,
    subdomain: org.subdomain,
    plan: org.plan,
    maxUsers: org.maxUsers,
    currentUserCount: org.currentUserCount,
    maxProperties: org.maxProperties,
    maxListingsPerProperty: org.maxListingsPerProperty,
    status: org.status,
    createdAt: toDateOnly(org.created_at),
    totalUsers: org.currentUserCount,
    totalOwners: derived.ownerCount,
    superUser: derived.superUser ? toSuperUserRef(derived.superUser) : null,
    billingEmail: org.billingEmail,
    renewalDate: toDateOnly(org.renewalDate),
    billingStatus: org.billingStatus,
    internalNotes: org.internalNotes,
    branding: toBrandingView(derived.branding),
  };
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npm test -- organizations.mapper`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add src/modules/organizations/organizations.types.ts src/modules/organizations/organizations.mapper.ts src/modules/organizations/organizations.mapper.spec.ts
git commit -m "feat(api): add SystemOrganization response types and mapper"
```

---

## Task 3: `ORG_ADMIN_LOCKED_FIELDS` constant

**Files:**
- Create: `api/src/modules/organizations/organizations.locked-fields.ts`
- Test: `api/src/modules/organizations/organizations.locked-fields.spec.ts`

**Interfaces:**
- Produces: `ORG_ADMIN_LOCKED_FIELDS` (readonly tuple, 14 entries), `OrgAdminLockedField` type.

- [ ] **Step 1: Write the failing test**

`api/src/modules/organizations/organizations.locked-fields.spec.ts`:
```ts
import { ORG_ADMIN_LOCKED_FIELDS } from "./organizations.locked-fields";

describe("ORG_ADMIN_LOCKED_FIELDS", () => {
  it("matches api/CLAUDE.md §6 verbatim (14 fields, in order)", () => {
    expect(ORG_ADMIN_LOCKED_FIELDS).toEqual([
      "plan",
      "maxUsers",
      "maxProperties",
      "maxListingsPerProperty",
      "status",
      "billingStatus",
      "billingEmail",
      "renewalDate",
      "cui",
      "legalForm",
      "registrationNumber",
      "subdomain",
      "internalNotes",
      "currentUserCount",
    ]);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- organizations.locked-fields`
Expected: FAIL — cannot find module `./organizations.locked-fields`.

- [ ] **Step 3: Write the constant**

`api/src/modules/organizations/organizations.locked-fields.ts`:
```ts
/** api/CLAUDE.md §6 — reproduced verbatim. Fields an ORG_ADMIN may never write via PATCH /api/organizations/:id. */
export const ORG_ADMIN_LOCKED_FIELDS = [
  "plan",
  "maxUsers",
  "maxProperties",
  "maxListingsPerProperty",
  "status",
  "billingStatus",
  "billingEmail",
  "renewalDate",
  "cui",
  "legalForm",
  "registrationNumber",
  "subdomain", // subdomain change requires sysadmin
  "internalNotes",
  "currentUserCount", // denormalized, never settable (see Resolved Ambiguities #6)
] as const;

export type OrgAdminLockedField = (typeof ORG_ADMIN_LOCKED_FIELDS)[number];
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- organizations.locked-fields`
Expected: PASS (1 test).

- [ ] **Step 5: Commit**

```bash
git add src/modules/organizations/organizations.locked-fields.ts src/modules/organizations/organizations.locked-fields.spec.ts
git commit -m "feat(api): add ORG_ADMIN_LOCKED_FIELDS constant"
```

---

## Task 4: DTOs

**Files:**
- Create: `api/src/modules/organizations/dto/branding-input.dto.ts`
- Create: `api/src/modules/organizations/dto/create-organization.dto.ts`
- Create: `api/src/modules/organizations/dto/update-organization.dto.ts`
- Create: `api/src/modules/organizations/dto/replace-organization.dto.ts`
- Test: `api/src/modules/organizations/dto/create-organization.dto.spec.ts`

**Interfaces:**
- Produces: `BrandingInputDto`, `CreateOrganizationDto`, `UpdateOrganizationDto`, `ReplaceOrganizationDto` (class-validator classes; the global `ValidationPipe` runs `whitelist: true, forbidNonWhitelisted: true, transform: true` against these).

- [ ] **Step 1: Write the failing test**

`api/src/modules/organizations/dto/create-organization.dto.spec.ts`:
```ts
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { CreateOrganizationDto } from "./create-organization.dto";

const validPayload = {
  name: "Test SRL",
  cui: "RO11112222",
  legalForm: "SRL",
  registrationNumber: "J1/1/2020",
  address: "Str. Exemplu 1",
  city: "Cluj-Napoca",
  county: "Cluj",
  contactEmail: "office@test.ro",
  contactPhone: "+40 700 000 000",
  website: "https://test.ro",
  subdomain: "testorg",
  plan: "Basic",
  billingEmail: "billing@test.ro",
  renewalDate: "2026-01-01",
};

describe("CreateOrganizationDto", () => {
  it("passes with only the required fields", async () => {
    const dto = plainToInstance(CreateOrganizationDto, validPayload);
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it("rejects an invalid contactEmail", async () => {
    const dto = plainToInstance(CreateOrganizationDto, { ...validPayload, contactEmail: "not-an-email" });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === "contactEmail")).toBe(true);
  });

  it("rejects an invalid plan enum value", async () => {
    const dto = plainToInstance(CreateOrganizationDto, { ...validPayload, plan: "Deluxe" });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === "plan")).toBe(true);
  });

  it("rejects a malformed renewalDate", async () => {
    const dto = plainToInstance(CreateOrganizationDto, { ...validPayload, renewalDate: "not-a-date" });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === "renewalDate")).toBe(true);
  });

  it("accepts an optional nested branding override with a valid hex color", async () => {
    const dto = plainToInstance(CreateOrganizationDto, {
      ...validPayload,
      branding: { primaryColor: "#000000", slug: "custom-slug" },
    });
    const errors = await validate(dto, { whitelist: true });
    expect(errors).toHaveLength(0);
  });

  it("rejects an invalid nested branding primaryColor", async () => {
    const dto = plainToInstance(CreateOrganizationDto, {
      ...validPayload,
      branding: { primaryColor: "not-a-color" },
    });
    const errors = await validate(dto);
    expect(errors.some((e) => e.property === "branding")).toBe(true);
  });

  it("accepts (and later ignores) the derived, wire-compatible extra fields", async () => {
    const dto = plainToInstance(CreateOrganizationDto, {
      ...validPayload,
      currentUserCount: 0,
      totalUsers: 0,
      totalOwners: 0,
      superUser: null,
    });
    const errors = await validate(dto, { whitelist: true });
    expect(errors).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- create-organization.dto`
Expected: FAIL — cannot find module `./create-organization.dto`.

- [ ] **Step 3: Write the branding input DTO**

`api/src/modules/organizations/dto/branding-input.dto.ts`:
```ts
import { IsOptional, IsString, Matches } from "class-validator";

/** Optional per-field override merged over the default TenantBranding on create/replace. */
export class BrandingInputDto {
  @IsOptional()
  @IsString()
  slug?: string;

  @IsOptional()
  @IsString()
  organizationName?: string;

  @IsOptional()
  @IsString()
  logoUrl?: string | null;

  @IsOptional()
  @IsString()
  logoAltText?: string;

  @IsOptional()
  @IsString()
  loginImageUrl?: string;

  @IsOptional()
  @IsString()
  loginImageAlt?: string;

  @IsOptional()
  @IsString()
  tagline?: string;

  @IsOptional()
  @Matches(/^#[0-9A-Fa-f]{6}$/, { message: "primaryColor must be a 6-digit hex color, e.g. #4F46E5" })
  primaryColor?: string;

  @IsOptional()
  @IsString()
  faviconUrl?: string | null;
}
```

- [ ] **Step 4: Write the create DTO**

`api/src/modules/organizations/dto/create-organization.dto.ts`:
```ts
import { Type } from "class-transformer";
import {
  IsEmail,
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import { BillingStatus, LegalForm, OrgPlan, OrgStatus } from "@prisma/client";
import { BrandingInputDto } from "./branding-input.dto";

/** Mirrors `../ui/src/types/organization.types.ts` → `CreateOrganizationDto = Omit<SystemOrganization, "id" | "createdAt">`. */
export class CreateOrganizationDto {
  @IsString()
  @MinLength(1)
  name!: string;

  @IsString()
  @MinLength(1)
  cui!: string;

  @IsEnum(LegalForm)
  legalForm!: LegalForm;

  @IsString()
  @MinLength(1)
  registrationNumber!: string;

  @IsString()
  @MinLength(1)
  address!: string;

  @IsString()
  @MinLength(1)
  city!: string;

  @IsString()
  @MinLength(1)
  county!: string;

  @IsEmail()
  contactEmail!: string;

  @IsString()
  @MinLength(1)
  contactPhone!: string;

  @IsString()
  website!: string;

  @IsString()
  @MinLength(1)
  subdomain!: string;

  @IsEnum(OrgPlan)
  plan!: OrgPlan;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxUsers?: number;

  @IsOptional()
  @IsInt()
  maxProperties?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxListingsPerProperty?: number;

  @IsOptional()
  @IsEnum(OrgStatus)
  status?: OrgStatus;

  @IsEmail()
  billingEmail!: string;

  @IsISO8601()
  renewalDate!: string;

  @IsOptional()
  @IsEnum(BillingStatus)
  billingStatus?: BillingStatus;

  @IsOptional()
  @IsString()
  internalNotes?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => BrandingInputDto)
  branding?: BrandingInputDto;

  // Derived/denormalized fields on the frontend's SystemOrganization type. Accepted for wire
  // compatibility (a naive client may spread the full TS shape) but always ignored by the service —
  // see "Resolved Ambiguities" #2, #3, #4, #6 in the plan.
  @IsOptional()
  @IsInt()
  currentUserCount?: number;

  @IsOptional()
  @IsInt()
  totalUsers?: number;

  @IsOptional()
  @IsInt()
  totalOwners?: number;

  @IsOptional()
  superUser?: unknown;
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npm test -- create-organization.dto`
Expected: PASS (7 tests).

- [ ] **Step 6: Write the update DTO**

`api/src/modules/organizations/dto/update-organization.dto.ts`:
```ts
import { IsEmail, IsEnum, IsInt, IsISO8601, IsOptional, IsString, Min } from "class-validator";
import { BillingStatus, LegalForm, OrgPlan, OrgStatus } from "@prisma/client";

/**
 * PATCH /api/organizations/:id body. Fields below the divider are `ORG_ADMIN_LOCKED_FIELDS`
 * (api/CLAUDE.md §6) — accepted here so SYSTEM_ADMINISTRATOR can set them, but
 * `OrganizationsService.assertNoLockedFieldViolations` rejects them for ORG_ADMIN with
 * `403 LOCKED_FIELD`. `branding` is deliberately NOT a field here — see Resolved Ambiguities #5.
 */
export class UpdateOrganizationDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsString()
  address?: string;

  @IsOptional()
  @IsString()
  city?: string;

  @IsOptional()
  @IsString()
  county?: string;

  @IsOptional()
  @IsEmail()
  contactEmail?: string;

  @IsOptional()
  @IsString()
  contactPhone?: string;

  @IsOptional()
  @IsString()
  website?: string;

  // ---- ORG_ADMIN_LOCKED_FIELDS (SYSTEM_ADMINISTRATOR only) ----

  @IsOptional()
  @IsEnum(OrgPlan)
  plan?: OrgPlan;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxUsers?: number;

  @IsOptional()
  @IsInt()
  maxProperties?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  maxListingsPerProperty?: number;

  @IsOptional()
  @IsEnum(OrgStatus)
  status?: OrgStatus;

  @IsOptional()
  @IsEnum(BillingStatus)
  billingStatus?: BillingStatus;

  @IsOptional()
  @IsEmail()
  billingEmail?: string;

  @IsOptional()
  @IsISO8601()
  renewalDate?: string;

  @IsOptional()
  @IsString()
  cui?: string;

  @IsOptional()
  @IsEnum(LegalForm)
  legalForm?: LegalForm;

  @IsOptional()
  @IsString()
  registrationNumber?: string;

  @IsOptional()
  @IsString()
  subdomain?: string;

  @IsOptional()
  @IsString()
  internalNotes?: string;

  /** Accepted so the locked-field check is uniform across all 14 fields; never persisted (Resolved Ambiguities #6). */
  @IsOptional()
  @IsInt()
  currentUserCount?: number;
}
```

- [ ] **Step 7: Write the replace DTO**

`api/src/modules/organizations/dto/replace-organization.dto.ts`:
```ts
import { CreateOrganizationDto } from "./create-organization.dto";

/** PUT /api/organizations/:id — full replace, SYSTEM_ADMINISTRATOR only. Same shape as create. */
export class ReplaceOrganizationDto extends CreateOrganizationDto {}
```

- [ ] **Step 8: Verify build**

Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 9: Commit**

```bash
git add src/modules/organizations/dto
git commit -m "feat(api): add organizations create/update/replace DTOs"
```

---

## Task 5: Repository

**Files:**
- Create: `api/src/modules/organizations/organizations.repository.ts`
- Test: `api/src/modules/organizations/organizations.repository.spec.ts`

**Interfaces:**
- Consumes: `PrismaService` (base client — `this.prisma.organization`, `this.prisma.user`, `this.prisma.tenantBranding`; **not** `this.prisma.tenant`, since `Organization` is platform-level).
- Produces:
  - `CreateOrganizationInput`, `UpdateOrganizationInput` (no `currentUserCount` field — see Resolved Ambiguities #6), `ReplaceOrganizationInput`, `BrandingCreateInput`.
  - `OrganizationsRepository`: `findAllActive()`, `findActiveById(id)`, `countOwnersByOrg(ids)`, `findSuperUsersByOrg(ids)`, `findBrandingsByOrg(ids)`, `create(input)`, `update(id, data)`, `replace(id, input)`, `softDelete(id)`.

- [ ] **Step 1: Write the failing test**

`api/src/modules/organizations/organizations.repository.spec.ts`:
```ts
import { OrganizationsRepository } from "./organizations.repository";
import { PrismaService } from "../../prisma/prisma.service";

function createMockPrisma() {
  return {
    organization: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
      upsert: jest.fn(),
    },
    user: {
      groupBy: jest.fn(),
      findMany: jest.fn(),
    },
    tenantBranding: {
      findMany: jest.fn(),
    },
    $transaction: jest.fn(),
  };
}

type MockPrisma = ReturnType<typeof createMockPrisma>;

describe("OrganizationsRepository", () => {
  let prisma: MockPrisma;
  let repo: OrganizationsRepository;

  beforeEach(() => {
    prisma = createMockPrisma();
    repo = new OrganizationsRepository(prisma as unknown as PrismaService);
  });

  it("findAllActive excludes soft-deleted rows, newest first", async () => {
    prisma.organization.findMany.mockResolvedValue([]);
    await repo.findAllActive();
    expect(prisma.organization.findMany).toHaveBeenCalledWith({
      where: { deletedAt: null },
      orderBy: { created_at: "desc" },
    });
  });

  it("findActiveById filters by id and deletedAt", async () => {
    prisma.organization.findFirst.mockResolvedValue(null);
    await repo.findActiveById("org1");
    expect(prisma.organization.findFirst).toHaveBeenCalledWith({
      where: { id: "org1", deletedAt: null },
    });
  });

  it("countOwnersByOrg maps groupBy rows to a Map keyed by organization_id", async () => {
    prisma.user.groupBy.mockResolvedValue([
      { organization_id: "org1", _count: { _all: 3 } },
      { organization_id: "org2", _count: { _all: 0 } },
    ]);
    const result = await repo.countOwnersByOrg(["org1", "org2"]);
    expect(result.get("org1")).toBe(3);
    expect(result.get("org2")).toBe(0);
    expect(prisma.user.groupBy).toHaveBeenCalledWith({
      by: ["organization_id"],
      where: { organization_id: { in: ["org1", "org2"] }, role: "OWNER" },
      _count: { _all: true },
    });
  });

  it("findSuperUsersByOrg keeps only the earliest ORG_ADMIN per org", async () => {
    const early = { id: "u1", organization_id: "org1", created_at: new Date("2024-01-01") };
    const later = { id: "u2", organization_id: "org1", created_at: new Date("2024-02-01") };
    prisma.user.findMany.mockResolvedValue([early, later]);
    const result = await repo.findSuperUsersByOrg(["org1"]);
    expect(result.get("org1")).toBe(early);
    expect(prisma.user.findMany).toHaveBeenCalledWith({
      where: { organization_id: { in: ["org1"] }, role: "ORG_ADMIN" },
      orderBy: { created_at: "asc" },
    });
  });

  it("findBrandingsByOrg maps rows to a Map keyed by organization_id", async () => {
    const row = { organization_id: "org1", slug: "test" };
    prisma.tenantBranding.findMany.mockResolvedValue([row]);
    const result = await repo.findBrandingsByOrg(["org1"]);
    expect(result.get("org1")).toBe(row);
  });

  it("create wraps organization + branding creation in a single transaction with currentUserCount forced to 0", async () => {
    const createdOrg = { id: "org1" };
    const tx = {
      organization: { create: jest.fn().mockResolvedValue(createdOrg) },
      tenantBranding: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma.$transaction.mockImplementation((cb: (tx: unknown) => unknown) => cb(tx));

    const input = {
      name: "Test",
      cui: "RO1",
      legalForm: "SRL" as const,
      registrationNumber: "J1",
      address: "A",
      city: "C",
      county: "Cty",
      contactEmail: "a@b.ro",
      contactPhone: "+40",
      website: "",
      subdomain: "test",
      plan: "Basic" as const,
      maxUsers: 100,
      maxProperties: -1,
      maxListingsPerProperty: 50,
      status: "PENDING" as const,
      billingEmail: "b@a.ro",
      renewalDate: new Date("2026-01-01"),
      billingStatus: "UP_TO_DATE" as const,
      internalNotes: "",
      branding: {
        slug: "test",
        organizationName: "Test",
        logoUrl: null,
        logoAltText: "Test",
        loginImageUrl: "https://x",
        loginImageAlt: "alt",
        tagline: "tag",
        primaryColor: "#4F46E5",
        faviconUrl: null,
      },
    };

    const result = await repo.create(input);

    expect(tx.organization.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ name: "Test", currentUserCount: 0 }),
    });
    expect(tx.tenantBranding.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ organization_id: "org1", slug: "test" }),
    });
    expect(result).toBe(createdOrg);
  });

  it("update forwards only the given data (never currentUserCount, which the type excludes)", async () => {
    prisma.organization.update.mockResolvedValue({ id: "org1" });
    await repo.update("org1", { name: "New name" });
    expect(prisma.organization.update).toHaveBeenCalledWith({
      where: { id: "org1" },
      data: { name: "New name" },
    });
  });

  it("softDelete sets deletedAt", async () => {
    prisma.organization.update.mockResolvedValue({ id: "org1" });
    await repo.softDelete("org1");
    expect(prisma.organization.update).toHaveBeenCalledWith({
      where: { id: "org1" },
      data: { deletedAt: expect.any(Date) },
    });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- organizations.repository`
Expected: FAIL — cannot find module `./organizations.repository`.

- [ ] **Step 3: Write the repository**

`api/src/modules/organizations/organizations.repository.ts`:
```ts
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- organizations.repository`
Expected: PASS (8 tests).

- [ ] **Step 5: Commit**

```bash
git add src/modules/organizations/organizations.repository.ts src/modules/organizations/organizations.repository.spec.ts
git commit -m "feat(api): add OrganizationsRepository"
```

---

## Task 6: Service (locked-field enforcement + business logic)

**Files:**
- Create: `api/src/modules/organizations/organizations.service.ts`
- Test: `api/src/modules/organizations/organizations.service.spec.ts`

**Interfaces:**
- Consumes: `OrganizationsRepository`, `PaginationQueryDto` (`src/common/dto/pagination-query.dto.ts`), `AccessTokenPayload` (`src/modules/auth/auth.types.ts`), `ORG_ADMIN_LOCKED_FIELDS`.
- Produces: `OrganizationsService.findAll`, `.findById`, `.create`, `.update`, `.replace`, `.remove`, and the dedicated `.assertNoLockedFieldViolations(role, dto)` method required by this plan's brief.

- [ ] **Step 1: Write the failing test**

`api/src/modules/organizations/organizations.service.spec.ts`:
```ts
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
      expect(() => service.assertNoLockedFieldViolations("ORG_ADMIN", dto)).toThrow(ForbiddenException);
    });

    it.each(ORG_ADMIN_LOCKED_FIELDS)("allows SYSTEM_ADMINISTRATOR to patch %s", (field) => {
      const dto = { [field]: SAMPLE_VALUES[field] };
      expect(() => service.assertNoLockedFieldViolations("SYSTEM_ADMINISTRATOR", dto)).not.toThrow();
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
        const response = (e as ForbiddenException).getResponse() as { code: string; fields: string[] };
        expect(response.code).toBe("LOCKED_FIELD");
        expect(response.fields).toEqual(["maxUsers", "plan"]);
      }
    });
  });

  describe("findById", () => {
    it("lets SYSTEM_ADMINISTRATOR read any organization", async () => {
      repo.findActiveById.mockResolvedValue({ id: "orgX" });
      const result = await service.findById("orgX", caller({ role: "SYSTEM_ADMINISTRATOR", organization_id: null }));
      expect(result.id).toBe("orgX");
    });

    it("lets ORG_ADMIN read their own organization", async () => {
      repo.findActiveById.mockResolvedValue({ id: "org1" });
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
      repo.create.mockResolvedValue({ id: "org1", plan: "Enterprise", maxUsers: 1000, currentUserCount: 0, renewalDate: new Date(), created_at: new Date() });
      await service.create({
        name: "N", cui: "C", legalForm: "SRL", registrationNumber: "R", address: "A", city: "Ci",
        county: "Co", contactEmail: "a@b.ro", contactPhone: "+40", website: "", subdomain: "s",
        plan: "Enterprise", billingEmail: "b@a.ro", renewalDate: "2026-01-01",
      } as never);
      expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ maxUsers: 1000 }));
    });

    it("respects an explicit maxUsers over the plan default", async () => {
      repo.create.mockResolvedValue({ id: "org1", plan: "Basic", maxUsers: 42, currentUserCount: 0, renewalDate: new Date(), created_at: new Date() });
      await service.create({
        name: "N", cui: "C", legalForm: "SRL", registrationNumber: "R", address: "A", city: "Ci",
        county: "Co", contactEmail: "a@b.ro", contactPhone: "+40", website: "", subdomain: "s",
        plan: "Basic", maxUsers: 42, billingEmail: "b@a.ro", renewalDate: "2026-01-01",
      } as never);
      expect(repo.create).toHaveBeenCalledWith(expect.objectContaining({ maxUsers: 42 }));
    });

    it("derives default branding from name/subdomain when branding is omitted", async () => {
      repo.create.mockResolvedValue({ id: "org1", plan: "Basic", maxUsers: 100, currentUserCount: 0, renewalDate: new Date(), created_at: new Date() });
      await service.create({
        name: "Acme SRL", cui: "C", legalForm: "SRL", registrationNumber: "R", address: "A", city: "Ci",
        county: "Co", contactEmail: "a@b.ro", contactPhone: "+40", website: "", subdomain: "acme",
        plan: "Basic", billingEmail: "b@a.ro", renewalDate: "2026-01-01",
      } as never);
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          branding: expect.objectContaining({ slug: "acme", organizationName: "Acme SRL", primaryColor: "#4F46E5" }),
        }),
      );
    });
  });

  describe("update", () => {
    it("rejects ORG_ADMIN patching another organization", async () => {
      await expect(service.update("org2", { name: "x" }, caller())).rejects.toThrow(ForbiddenException);
      expect(repo.update).not.toHaveBeenCalled();
    });

    it("rejects ORG_ADMIN patching a locked field on their own org", async () => {
      await expect(service.update("org1", { maxUsers: 999 }, caller())).rejects.toThrow(ForbiddenException);
      expect(repo.update).not.toHaveBeenCalled();
    });

    it("lets ORG_ADMIN patch unlocked fields on their own org", async () => {
      repo.findActiveById.mockResolvedValue({ id: "org1" });
      repo.update.mockResolvedValue({ id: "org1", renewalDate: new Date(), created_at: new Date() });
      await service.update("org1", { name: "New name" }, caller());
      expect(repo.update).toHaveBeenCalledWith("org1", { name: "New name" });
    });

    it("never forwards currentUserCount even for SYSTEM_ADMINISTRATOR", async () => {
      repo.findActiveById.mockResolvedValue({ id: "org1" });
      repo.update.mockResolvedValue({ id: "org1", renewalDate: new Date(), created_at: new Date() });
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
        service.update("org1", { name: "x" }, caller({ role: "SYSTEM_ADMINISTRATOR", organization_id: null })),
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
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- organizations.service`
Expected: FAIL — cannot find module `./organizations.service`.

- [ ] **Step 3: Write the service**

`api/src/modules/organizations/organizations.service.ts`:
```ts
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

const DEFAULT_LOGIN_IMAGE_URL = "https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=800&q=80";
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

  async update(id: string, dto: UpdateOrganizationDto, caller: AccessTokenPayload): Promise<SystemOrganization> {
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
      throw new ForbiddenException({ code: "FORBIDDEN", message: "Cannot access another organization." });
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
    if (dto.maxListingsPerProperty !== undefined) input.maxListingsPerProperty = dto.maxListingsPerProperty;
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- organizations.service`
Expected: PASS (44 tests — 28 from the `it.each` locked-fields loops + 16 others).

- [ ] **Step 5: Commit**

```bash
git add src/modules/organizations/organizations.service.ts src/modules/organizations/organizations.service.spec.ts
git commit -m "feat(api): add OrganizationsService with locked-field enforcement"
```

---

## Task 7: Controller

**Files:**
- Create: `api/src/modules/organizations/organizations.controller.ts`

**Interfaces:**
- Consumes: `OrganizationsService`, `@Roles`, `@CheckAbilities`, `@CurrentUser`, `@Audit`, `PaginationQueryDto`.
- Produces: `GET /api/organizations`, `GET /api/organizations/:id`, `POST /api/organizations`, `PATCH /api/organizations/:id`, `PUT /api/organizations/:id`, `DELETE /api/organizations/:id`.

- [ ] **Step 1: Write the controller**

`api/src/modules/organizations/organizations.controller.ts`:
```ts
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { CheckAbilities } from "../../common/decorators/check-abilities.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import { PaginationQueryDto } from "../../common/dto/pagination-query.dto";
import { Audit } from "../../common/interceptors/audit.interceptor";
import { AccessTokenPayload } from "../auth/auth.types";
import { CreateOrganizationDto } from "./dto/create-organization.dto";
import { ReplaceOrganizationDto } from "./dto/replace-organization.dto";
import { UpdateOrganizationDto } from "./dto/update-organization.dto";
import { OrganizationsListResult, OrganizationsService } from "./organizations.service";
import { SystemOrganization } from "./organizations.types";

@Controller("organizations")
export class OrganizationsController {
  constructor(private readonly organizations: OrganizationsService) {}

  @Get()
  @Roles("SYSTEM_ADMINISTRATOR")
  @CheckAbilities({ action: "read", subject: "Organization" })
  findAll(@Query() query: PaginationQueryDto): Promise<OrganizationsListResult> {
    return this.organizations.findAll(query);
  }

  @Get(":id")
  @Roles("SYSTEM_ADMINISTRATOR", "ORG_ADMIN")
  @CheckAbilities({ action: "read", subject: "Organization" })
  findOne(
    @Param("id") id: string,
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<SystemOrganization> {
    return this.organizations.findById(id, user);
  }

  @Post()
  @Roles("SYSTEM_ADMINISTRATOR")
  @CheckAbilities({ action: "create", subject: "Organization" })
  @Audit({ action: "organization.create", entity: "Organization" })
  create(@Body() dto: CreateOrganizationDto): Promise<SystemOrganization> {
    return this.organizations.create(dto);
  }

  @Patch(":id")
  @Roles("SYSTEM_ADMINISTRATOR", "ORG_ADMIN")
  @CheckAbilities({ action: "update", subject: "Organization" })
  @Audit({ action: "organization.update", entity: "Organization" })
  update(
    @Param("id") id: string,
    @Body() dto: UpdateOrganizationDto,
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<SystemOrganization> {
    return this.organizations.update(id, dto, user);
  }

  @Put(":id")
  @Roles("SYSTEM_ADMINISTRATOR")
  @CheckAbilities({ action: "update", subject: "Organization" })
  @Audit({ action: "organization.replace", entity: "Organization" })
  replace(
    @Param("id") id: string,
    @Body() dto: ReplaceOrganizationDto,
  ): Promise<SystemOrganization> {
    return this.organizations.replace(id, dto);
  }

  @Delete(":id")
  @Roles("SYSTEM_ADMINISTRATOR")
  @CheckAbilities({ action: "delete", subject: "Organization" })
  @Audit({ action: "organization.delete", entity: "Organization" })
  @HttpCode(204)
  async remove(@Param("id") id: string): Promise<void> {
    await this.organizations.remove(id);
  }
}
```

- [ ] **Step 2: Verify build**

Run: `npm run build`
Expected: build succeeds (`OrganizationsModule` does not exist yet, so this controller is not yet wired into the app — the build only type-checks the file in isolation as part of the full project compile; if `tsc` reports it as unused/unreachable that is fine, it will be wired in Task 8).

- [ ] **Step 3: Commit**

```bash
git add src/modules/organizations/organizations.controller.ts
git commit -m "feat(api): add OrganizationsController"
```

---

## Task 8: Module + AppModule wiring

**Files:**
- Create: `api/src/modules/organizations/organizations.module.ts`
- Modify: `api/src/app.module.ts`

**Interfaces:**
- Produces: `OrganizationsModule`, registered in `AppModule.imports`.

- [ ] **Step 1: Write the module**

`api/src/modules/organizations/organizations.module.ts`:
```ts
import { Module } from "@nestjs/common";
import { OrganizationsController } from "./organizations.controller";
import { OrganizationsRepository } from "./organizations.repository";
import { OrganizationsService } from "./organizations.service";

@Module({
  controllers: [OrganizationsController],
  providers: [OrganizationsService, OrganizationsRepository],
  exports: [OrganizationsService],
})
export class OrganizationsModule {}
```

`PrismaModule` is `@Global()` (foundation plan Task 1), so `PrismaService` is available to `OrganizationsRepository` without importing `PrismaModule` here.

- [ ] **Step 2: Wire it into AppModule**

Modify `api/src/app.module.ts` — add the import to the `imports` array (leave everything else from the foundation plan's Task 10 untouched):

```ts
import { OrganizationsModule } from "./modules/organizations/organizations.module";
```
```ts
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    PrismaModule,
    AuthModule,
    OrganizationsModule,
  ],
  // ...controllers/providers unchanged from the foundation plan...
})
export class AppModule {}
```

- [ ] **Step 3: Verify the app boots**

Run: `npm run start:dev` (then Ctrl-C once routes are mapped)
Expected: logs show `Mapped {/api/organizations, GET} route`, `{/api/organizations/:id, GET}`, `{/api/organizations, POST}`, `{/api/organizations/:id, PATCH}`, `{/api/organizations/:id, PUT}`, `{/api/organizations/:id, DELETE}`; no DI errors.

- [ ] **Step 4: Run the whole unit suite**

Run: `npm test`
Expected: all suites pass (auth + foundation + organizations).

- [ ] **Step 5: Commit**

```bash
git add src/modules/organizations/organizations.module.ts src/app.module.ts
git commit -m "feat(api): wire OrganizationsModule into AppModule"
```

---

## Task 9: End-to-end coverage

**Files:**
- Create: `api/test/organizations.e2e-spec.ts`

**Interfaces:**
- Consumes: the full app via `AppModule`, `PrismaService`, `CryptoService`, Supertest. Creates its own fixture organizations/users and cleans them up.

**Prerequisite:** DB is up (`npm run db:up`) and migrated through this plan's Task 1.

- [ ] **Step 1: Write the e2e suite**

`api/test/organizations.e2e-spec.ts`:
```ts
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import cookieParser from "cookie-parser";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { CryptoService } from "../src/common/services/crypto.service";
import { PrismaService } from "../src/prisma/prisma.service";

const PASSWORD = "Password123!";

describe("Organizations (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let sysAdminToken: string;
  let orgAdminAToken: string;
  let orgA: { id: string };
  let orgB: { id: string };
  let sysAdminUserId: string;
  let orgAdminUserId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api");
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    const crypto = app.get(CryptoService);
    const passwordHash = await crypto.hashPassword(PASSWORD);

    orgA = await prisma.organization.create({
      data: {
        name: "Org A", cui: "ROE2EA", legalForm: "SRL", registrationNumber: "J1/1/2020",
        address: "Str A", city: "Cluj-Napoca", county: "Cluj", contactEmail: "a@e2e.ro",
        contactPhone: "+40700000001", website: "", subdomain: "e2e-org-a", plan: "Basic",
        maxUsers: 100, currentUserCount: 0, maxProperties: -1, maxListingsPerProperty: 50,
        status: "ACTIVE", billingEmail: "billing-a@e2e.ro", renewalDate: new Date("2026-01-01"),
        billingStatus: "UP_TO_DATE", internalNotes: "",
      },
    });
    orgB = await prisma.organization.create({
      data: {
        name: "Org B", cui: "ROE2EB", legalForm: "SRL", registrationNumber: "J1/2/2020",
        address: "Str B", city: "Cluj-Napoca", county: "Cluj", contactEmail: "b@e2e.ro",
        contactPhone: "+40700000002", website: "", subdomain: "e2e-org-b", plan: "Pro",
        maxUsers: 300, currentUserCount: 0, maxProperties: -1, maxListingsPerProperty: 50,
        status: "ACTIVE", billingEmail: "billing-b@e2e.ro", renewalDate: new Date("2026-01-01"),
        billingStatus: "UP_TO_DATE", internalNotes: "",
      },
    });

    const sysAdmin = await prisma.user.create({
      data: {
        email: "sysadmin@e2e.ro", passwordHash, firstName: "Sys", lastName: "Admin",
        avatarInitials: "SA", role: "SYSTEM_ADMINISTRATOR", status: "ACTIVE", organization_id: null,
      },
    });
    sysAdminUserId = sysAdmin.id;

    const orgAdminA = await prisma.user.create({
      data: {
        email: "orgadmin-a@e2e.ro", passwordHash, firstName: "Org", lastName: "AdminA",
        avatarInitials: "OA", role: "ORG_ADMIN", status: "ACTIVE", organization_id: orgA.id,
      },
    });
    orgAdminUserId = orgAdminA.id;

    const sysLogin = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: "sysadmin@e2e.ro", password: PASSWORD });
    sysAdminToken = sysLogin.body.token;

    const orgAdminLogin = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: "orgadmin-a@e2e.ro", password: PASSWORD });
    orgAdminAToken = orgAdminLogin.body.token;
  });

  afterAll(async () => {
    await prisma.userSession.deleteMany({ where: { user_id: { in: [sysAdminUserId, orgAdminUserId] } } });
    await prisma.refreshToken.deleteMany({ where: { user_id: { in: [sysAdminUserId, orgAdminUserId] } } });
    await prisma.user.deleteMany({ where: { id: { in: [sysAdminUserId, orgAdminUserId] } } });
    await prisma.tenantBranding.deleteMany({ where: { organization_id: { in: [orgA.id, orgB.id] } } });
    await prisma.organization.deleteMany({ where: { id: { in: [orgA.id, orgB.id] } } });
    await app.close();
  });

  it("lets SYSTEM_ADMINISTRATOR list all organizations with derived fields", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/organizations")
      .set("Authorization", `Bearer ${sysAdminToken}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    const a = res.body.find((o: { id: string }) => o.id === orgA.id);
    expect(a.totalUsers).toBe(1);
    expect(a.superUser.email).toBe("orgadmin-a@e2e.ro");
    expect(a.branding.organizationId).toBe(orgA.id);
  });

  it("blocks ORG_ADMIN from listing all organizations", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/organizations")
      .set("Authorization", `Bearer ${orgAdminAToken}`);
    expect(res.status).toBe(403);
  });

  it("lets ORG_ADMIN read their own organization", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/organizations/${orgA.id}`)
      .set("Authorization", `Bearer ${orgAdminAToken}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(orgA.id);
  });

  it("blocks ORG_ADMIN from reading another organization", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/organizations/${orgB.id}`)
      .set("Authorization", `Bearer ${orgAdminAToken}`);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("FORBIDDEN");
  });

  it("lets ORG_ADMIN patch an unlocked field on their own org", async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/organizations/${orgA.id}`)
      .set("Authorization", `Bearer ${orgAdminAToken}`)
      .send({ contactPhone: "+40711111111" });
    expect(res.status).toBe(200);
    expect(res.body.contactPhone).toBe("+40711111111");
  });

  it("rejects ORG_ADMIN patching a locked field with 403 LOCKED_FIELD", async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/organizations/${orgA.id}`)
      .set("Authorization", `Bearer ${orgAdminAToken}`)
      .send({ maxUsers: 500 });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe("LOCKED_FIELD");
  });

  it("lets SYSTEM_ADMINISTRATOR patch a locked field", async () => {
    const res = await request(app.getHttpServer())
      .patch(`/api/organizations/${orgA.id}`)
      .set("Authorization", `Bearer ${sysAdminToken}`)
      .send({ maxUsers: 250 });
    expect(res.status).toBe(200);
    expect(res.body.maxUsers).toBe(250);
  });

  it("defaults maxUsers from plan on create when omitted, and soft-deletes on DELETE", async () => {
    const create = await request(app.getHttpServer())
      .post("/api/organizations")
      .set("Authorization", `Bearer ${sysAdminToken}`)
      .send({
        name: "Org C", cui: "ROE2EC", legalForm: "SRL", registrationNumber: "J1/3/2020",
        address: "Str C", city: "Cluj-Napoca", county: "Cluj", contactEmail: "c@e2e.ro",
        contactPhone: "+40700000003", website: "", subdomain: "e2e-org-c", plan: "Enterprise",
        billingEmail: "billing-c@e2e.ro", renewalDate: "2026-01-01",
      });
    expect(create.status).toBe(201);
    expect(create.body.maxUsers).toBe(1000);
    const newId = create.body.id as string;

    const del = await request(app.getHttpServer())
      .delete(`/api/organizations/${newId}`)
      .set("Authorization", `Bearer ${sysAdminToken}`);
    expect(del.status).toBe(204);

    const list = await request(app.getHttpServer())
      .get("/api/organizations")
      .set("Authorization", `Bearer ${sysAdminToken}`);
    expect(list.body.some((o: { id: string }) => o.id === newId)).toBe(false);

    await prisma.tenantBranding.deleteMany({ where: { organization_id: newId } });
    await prisma.organization.delete({ where: { id: newId } });
  });
});
```

- [ ] **Step 2: Run the e2e suite**

Run: `npm run test:e2e -- organizations`
Expected: PASS (9 tests). If Jest reports open handles, that is the DB pool closing after `app.close()` and is harmless; add `--forceExit` if needed.

- [ ] **Step 3: Commit**

```bash
git add test/organizations.e2e-spec.ts
git commit -m "test(api): add end-to-end organizations coverage"
```

---

## Self-Review Notes

- **Spec coverage:** All six `/api/organizations/*` endpoints from `api/CLAUDE.md` §3 implemented with the exact role matrix from that table. `ORG_ADMIN_LOCKED_FIELDS` (§6) reproduced verbatim and unit-tested per field for both ORG_ADMIN (rejected) and SYSTEM_ADMINISTRATOR (allowed). Response shape matches `../ui/src/data/mock-system-organizations.ts` → `SystemOrganization` field-for-field, including the three derived fields (`totalUsers`, `totalOwners`, `superUser`) and the embedded `branding`.
- **Deferred to later plans:** `PATCH /api/branding/:orgId` (branding module, 07) is the only way to change branding after creation. The Users module (02) owns all writes to `Organization.currentUserCount` transactionally: this module never increments/decrements it and structurally cannot from its own PATCH/PUT paths (Resolved Ambiguities #6).
- **Cross-cutting note for later module authors:** this is the reference example for a **platform-level, non-tenant-scoped** module — repositories use the base `PrismaService` client directly (no `.tenant`), and `findUnique`/`update`/`upsert` by `id` are correct here (unlike tenant-scoped modules, which must use `findFirst`/`updateMany`/`deleteMany`).
