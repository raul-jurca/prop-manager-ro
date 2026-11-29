# Notifications Module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the `/api/notifications/*` REST surface (list / mark-read / mark-all-read / delete) scoped to the caller's own inbox, and the shared `NotificationsService.create()` producer that other modules (Listings, Users, Sessions, …) call to insert a `Notification` row and push it live via Socket.io.

**Architecture:** `NotificationsController` (thin: DTO → service → response) sits behind the global `JwtAccessGuard`; it delegates to `NotificationsService`, which owns all business rules (ownership checks, unread filtering, pagination math, the realtime emit) and never touches Prisma directly. `NotificationsRepository` is the only place that calls `PrismaService`. `NotificationsService.create()` is the cross-module contract other modules' plans consume directly via DI — it writes the row and then calls `RealtimeService.emitNotificationNew(userId, notification)`, guarded so this plan works whether or not the Realtime module (plan 10) has landed yet.

**Tech Stack:** NestJS 11, Prisma 6, class-validator, Jest (+ Supertest for e2e).

## Global Constraints

- Global route prefix `/api` (controller path `notifications` ⇒ `/api/notifications`).
- Tenant isolation: every tenant-scoped query filters by `organization_id` from the JWT (automatic via `this.prisma.tenant`). `SYSTEM_ADMINISTRATOR` may target another org via `?organizationId=`.
- Response envelopes (§9): collection `{ data: T[], meta: { total, page, limit } }`, single `{ data: T }`.
- Pagination (§9): `?page=1&limit=20&sort=created_at&order=desc`; clamp `1 ≤ page`, `1 ≤ limit ≤ 100`. Reuse `PaginationQueryDto` from `src/common/dto/pagination-query.dto.ts` (`.pageValue`, `.limitValue`, `.skip`, `.wantsEnvelope`).
- Audit every mutation: decorate mutating handlers with `@Audit({ action: "<entity>.<verb>", entity: "<Entity>" })` (the global `AuditInterceptor` writes the `AuditLog` row).
- Enum values match `api/CLAUDE.md` §2 verbatim.
- **No `any`** — use `unknown` + narrowing. Explicit return types on public methods.
- Tenant-scoped by-id lookups MUST use `findFirst`/`updateMany`/`deleteMany` — never `findUnique`/`update`/`delete`.
- Never mutate business data outside a repository; services never call Prisma directly.

## Module boundary notes (ambiguity resolved while researching this plan)

1. **No frontend `notifications.service.ts` exists.** `../ui/src/components/layout/notifications-bell.tsx` and `../ui/src/routes/notifications.tsx` both hold fully local, hard-coded mock state (`useState` seeds, no API calls) — there is nothing to mirror wire-for-wire. The contract for this plan comes entirely from `api/CLAUDE.md` §3 (Notifications module table), §2 (`Notification` model / `NotificationType` enum) and §8 (`notification:new` event).
2. **No role gating.** Unlike Organizations/Users/Properties/Listings, the §3 Notifications table has no "Roles" column — every row just says `Auth: yes`, scoped to `jwt.sub`. This plan deliberately omits `@Roles(...)` and `@CheckAbilities(...)` on all four handlers: it's a personal inbox, not an org-RBAC resource, and gating on `@CheckAbilities({ action: "read", subject: "Notification" })` would incorrectly 403 the `DEVELOPER` role (the foundation `CaslAbilityFactory` only grants `DEVELOPER` `read AuditLog`, not `read Notification`) even though `DEVELOPER` is one of the roles the mock `NotificationsBell` renders for today. Authentication alone (the global `JwtAccessGuard`) plus explicit `user_id = jwt.sub` filtering in every repository query is the correct and sufficient guard here.
3. **`GET /api/notifications` always returns the full `{ data, meta }` envelope**, per this plan's brief — this is a brand-new endpoint (no legacy bare-array contract to preserve), so it does not use the opt-in `@UseEnvelope()` / `?envelope=1` mechanism. The inherited `envelope` / `wantsEnvelope` getter on `PaginationQueryDto` is accepted on the query DTO but intentionally unused.
4. **`sort` / `order` are accepted but not applied.** A notification inbox only has one sensible order — newest first (`created_at desc`) — so the repository always orders that way. This is a deliberate YAGNI simplification; nothing in the frontend re-sorts notifications.
5. **`POST /api/notifications/:id/read` returns the raw `Notification` row**, not wrapped in `{ data }`. This matches the foundation `AuditInterceptor`'s `extractId(result)`, which reads `result.id` at the top level — wrapping in `{ data }` would hide the id from the audit row. `api/CLAUDE.md` §9's "endpoints that deviate from the envelope" list already establishes precedent for a handful of raw-shape endpoints; this is one more, narrowly scoped to this single handler.
6. **The Prisma schema (`Notification` model + `NotificationType` enum) already exists** as part of the foundation plan (`2026-07-09-00-foundation-shared-infra.md`, Task 2) — including `Notification` being listed in `TENANT_SCOPED_MODELS` inside `prisma-tenant.extension.ts`. This plan does not touch `schema.prisma` or run a migration; it only consumes the generated `@prisma/client` types.
7. **`RealtimeService` is an `@Optional()` dependency, guarded at every call site** (`this.realtime?.emitNotificationNew(...)`). Per the execution-order README, plan 09 (this plan) depends on plan 10 (Realtime), which is numbered *after* it — this plan is written to run correctly whether plan 10 has landed yet or not (see Task 3 and Task 4 notes).
8. **Reads use `this.prisma.tenant.notification`** (the tenant-guarded client), not the base client, since `Notification` is in `TENANT_SCOPED_MODELS`. This is a defense-in-depth measure on top of the explicit `user_id` filter that every query already carries — for `SYSTEM_ADMINISTRATOR` (whose JWT `organization_id` is `null`), the tenant extension is a no-op, so sysadmin's own notifications (which also carry `organization_id: null`) are unaffected.

---

## File Structure

```
api/
├── src/
│   ├── app.module.ts                                       # Task 4 (modify: register NotificationsModule)
│   └── modules/
│       └── notifications/
│           ├── notifications.repository.ts                 # Task 1 (create)
│           ├── notifications.repository.spec.ts            # Task 1 (create)
│           ├── dto/
│           │   ├── notifications-query.dto.ts               # Task 2 (create)
│           │   └── notifications-query.dto.spec.ts          # Task 2 (create)
│           ├── notifications.service.ts                     # Task 3 (create)
│           ├── notifications.service.spec.ts                 # Task 3 (create)
│           ├── notifications.controller.ts                   # Task 4 (create)
│           ├── notifications.controller.spec.ts              # Task 4 (create)
│           └── notifications.module.ts                       # Task 4 (create)
└── test/
    └── notifications.e2e-spec.ts                            # Task 5 (create)
```

---

## Task 1: `NotificationsRepository`

**Files:**
- Create: `api/src/modules/notifications/notifications.repository.ts`
- Test: `api/src/modules/notifications/notifications.repository.spec.ts`

**Interfaces:**
- Consumes: `PrismaService` (`src/prisma/prisma.service.ts`) — uses `this.prisma.tenant.notification` (tenant-guarded client; see boundary note 8).
- Produces:
  - `interface CreateNotificationData { userId: string; organizationId: string | null; type: NotificationType; title: string; body: string; payload?: Prisma.InputJsonValue }`
  - `NotificationsRepository.create(data: CreateNotificationData): Promise<Notification>`
  - `NotificationsRepository.findManyForUser(userId: string, opts: { unreadOnly: boolean; skip: number; take: number }): Promise<Notification[]>`
  - `NotificationsRepository.countForUser(userId: string, opts: { unreadOnly: boolean }): Promise<number>`
  - `NotificationsRepository.markRead(id: string, userId: string): Promise<Notification | null>` — `null` when the row doesn't exist or isn't owned by `userId`.
  - `NotificationsRepository.markAllRead(userId: string): Promise<number>` — count of rows updated.
  - `NotificationsRepository.remove(id: string, userId: string): Promise<boolean>` — `false` when nothing was deleted.

- [ ] **Step 1: Write the failing test**

`api/src/modules/notifications/notifications.repository.spec.ts`:
```ts
import { NotificationsRepository } from "./notifications.repository";
import { PrismaService } from "../../prisma/prisma.service";

function prismaMock() {
  return {
    tenant: {
      notification: {
        create: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        updateMany: jest.fn(),
        findFirst: jest.fn(),
        deleteMany: jest.fn(),
      },
    },
  };
}

describe("NotificationsRepository", () => {
  it("creates a notification with the explicit organization_id, including null", async () => {
    const prisma = prismaMock();
    prisma.tenant.notification.create.mockResolvedValue({ id: "n1" });
    const repo = new NotificationsRepository(prisma as unknown as PrismaService);

    await repo.create({
      userId: "u1",
      organizationId: null,
      type: "GENERIC",
      title: "Hi",
      body: "Body",
    });

    expect(prisma.tenant.notification.create).toHaveBeenCalledWith({
      data: {
        user_id: "u1",
        organization_id: null,
        type: "GENERIC",
        title: "Hi",
        body: "Body",
        payload: undefined,
      },
    });
  });

  it("filters by readAt: null when unreadOnly is true", async () => {
    const prisma = prismaMock();
    prisma.tenant.notification.findMany.mockResolvedValue([]);
    const repo = new NotificationsRepository(prisma as unknown as PrismaService);

    await repo.findManyForUser("u1", { unreadOnly: true, skip: 0, take: 20 });

    expect(prisma.tenant.notification.findMany).toHaveBeenCalledWith({
      where: { user_id: "u1", readAt: null },
      orderBy: { created_at: "desc" },
      skip: 0,
      take: 20,
    });
  });

  it("omits the readAt filter when unreadOnly is false", async () => {
    const prisma = prismaMock();
    prisma.tenant.notification.findMany.mockResolvedValue([]);
    const repo = new NotificationsRepository(prisma as unknown as PrismaService);

    await repo.findManyForUser("u1", { unreadOnly: false, skip: 10, take: 5 });

    expect(prisma.tenant.notification.findMany).toHaveBeenCalledWith({
      where: { user_id: "u1" },
      orderBy: { created_at: "desc" },
      skip: 10,
      take: 5,
    });
  });

  it("returns null from markRead when nothing matched (missing or not owned)", async () => {
    const prisma = prismaMock();
    prisma.tenant.notification.updateMany.mockResolvedValue({ count: 0 });
    const repo = new NotificationsRepository(prisma as unknown as PrismaService);

    const result = await repo.markRead("missing", "u1");

    expect(result).toBeNull();
    expect(prisma.tenant.notification.findFirst).not.toHaveBeenCalled();
  });

  it("re-fetches and returns the row from markRead when the update matched", async () => {
    const prisma = prismaMock();
    prisma.tenant.notification.updateMany.mockResolvedValue({ count: 1 });
    prisma.tenant.notification.findFirst.mockResolvedValue({ id: "n1", readAt: new Date() });
    const repo = new NotificationsRepository(prisma as unknown as PrismaService);

    const result = await repo.markRead("n1", "u1");

    expect(prisma.tenant.notification.updateMany).toHaveBeenCalledWith({
      where: { id: "n1", user_id: "u1" },
      data: { readAt: expect.any(Date) },
    });
    expect(result).toEqual({ id: "n1", readAt: expect.any(Date) });
  });

  it("returns false from remove when nothing was deleted", async () => {
    const prisma = prismaMock();
    prisma.tenant.notification.deleteMany.mockResolvedValue({ count: 0 });
    const repo = new NotificationsRepository(prisma as unknown as PrismaService);

    expect(await repo.remove("missing", "u1")).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- notifications.repository`
Expected: FAIL — cannot find module `./notifications.repository`.

- [ ] **Step 3: Write the implementation**

`api/src/modules/notifications/notifications.repository.ts`:
```ts
import { Injectable } from "@nestjs/common";
import { Notification, NotificationType, Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

export interface CreateNotificationData {
  userId: string;
  organizationId: string | null;
  type: NotificationType;
  title: string;
  body: string;
  payload?: Prisma.InputJsonValue;
}

export interface FindManyOpts {
  unreadOnly: boolean;
  skip: number;
  take: number;
}

@Injectable()
export class NotificationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: CreateNotificationData): Promise<Notification> {
    return this.prisma.tenant.notification.create({
      data: {
        user_id: data.userId,
        organization_id: data.organizationId,
        type: data.type,
        title: data.title,
        body: data.body,
        payload: data.payload,
      },
    });
  }

  findManyForUser(userId: string, opts: FindManyOpts): Promise<Notification[]> {
    return this.prisma.tenant.notification.findMany({
      where: { user_id: userId, ...(opts.unreadOnly ? { readAt: null } : {}) },
      orderBy: { created_at: "desc" },
      skip: opts.skip,
      take: opts.take,
    });
  }

  countForUser(userId: string, opts: { unreadOnly: boolean }): Promise<number> {
    return this.prisma.tenant.notification.count({
      where: { user_id: userId, ...(opts.unreadOnly ? { readAt: null } : {}) },
    });
  }

  async markRead(id: string, userId: string): Promise<Notification | null> {
    const { count } = await this.prisma.tenant.notification.updateMany({
      where: { id, user_id: userId },
      data: { readAt: new Date() },
    });
    if (count === 0) {
      return null;
    }
    return this.prisma.tenant.notification.findFirst({ where: { id, user_id: userId } });
  }

  async markAllRead(userId: string): Promise<number> {
    const { count } = await this.prisma.tenant.notification.updateMany({
      where: { user_id: userId, readAt: null },
      data: { readAt: new Date() },
    });
    return count;
  }

  async remove(id: string, userId: string): Promise<boolean> {
    const { count } = await this.prisma.tenant.notification.deleteMany({
      where: { id, user_id: userId },
    });
    return count > 0;
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- notifications.repository`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/modules/notifications/notifications.repository.ts src/modules/notifications/notifications.repository.spec.ts
git commit -m "feat(api): add NotificationsRepository"
```

---

## Task 2: `NotificationsQueryDto`

**Files:**
- Create: `api/src/modules/notifications/dto/notifications-query.dto.ts`
- Test: `api/src/modules/notifications/dto/notifications-query.dto.spec.ts`

**Interfaces:**
- Consumes: `PaginationQueryDto` (`src/common/dto/pagination-query.dto.ts`).
- Produces: `NotificationsQueryDto extends PaginationQueryDto { unread?: "0" | "1" }`.

- [ ] **Step 1: Write the failing test**

`api/src/modules/notifications/dto/notifications-query.dto.spec.ts`:
```ts
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { NotificationsQueryDto } from "./notifications-query.dto";

describe("NotificationsQueryDto", () => {
  it("accepts unread=1 and inherits pagination defaults", async () => {
    const dto = plainToInstance(NotificationsQueryDto, { unread: "1" });
    const errors = await validate(dto);

    expect(errors).toHaveLength(0);
    expect(dto.unread).toBe("1");
    expect(dto.pageValue).toBe(1);
    expect(dto.limitValue).toBe(20);
    expect(dto.skip).toBe(0);
  });

  it("rejects an invalid unread value", async () => {
    const dto = plainToInstance(NotificationsQueryDto, { unread: "yes" });
    const errors = await validate(dto);

    expect(errors).toHaveLength(1);
    expect(errors[0].property).toBe("unread");
  });

  it("clamps page/limit like the base PaginationQueryDto", () => {
    const dto = plainToInstance(NotificationsQueryDto, { page: "3", limit: "500" });

    expect(dto.pageValue).toBe(3);
    expect(dto.limitValue).toBe(100);
    expect(dto.skip).toBe(200);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- notifications-query.dto`
Expected: FAIL — cannot find module `./notifications-query.dto`.

- [ ] **Step 3: Write the implementation**

`api/src/modules/notifications/dto/notifications-query.dto.ts`:
```ts
import { IsIn, IsOptional } from "class-validator";
import { PaginationQueryDto } from "../../../common/dto/pagination-query.dto";

export class NotificationsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(["0", "1"])
  unread?: string;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- notifications-query.dto`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/modules/notifications/dto/notifications-query.dto.ts src/modules/notifications/dto/notifications-query.dto.spec.ts
git commit -m "feat(api): add NotificationsQueryDto"
```

---

## Task 3: `NotificationsService`

**Files:**
- Create: `api/src/modules/notifications/notifications.service.ts`
- Test: `api/src/modules/notifications/notifications.service.spec.ts`

**Interfaces:**
- Consumes: `NotificationsRepository` (Task 1), `NotificationsQueryDto` (Task 2), `RealtimeService` (`src/modules/realtime/realtime.service.ts`, produced by plan 10 — injected `@Optional()`, see boundary note 7).
- Produces (this is the **cross-module contract** other module plans — Listings' `ListingStateMachineService`, Users' invite/toggle flows, Sessions — consume via DI):
  - `NotificationsService.create(input: { userId: string; organizationId: string | null; type: NotificationType; title: string; body: string; payload?: unknown }): Promise<Notification>` — inserts the row and emits `notification:new`.
  - `NotificationsService.listForUser(userId: string, query: NotificationsQueryDto): Promise<{ data: Notification[]; meta: { total: number; page: number; limit: number } }>`
  - `NotificationsService.markRead(id: string, userId: string): Promise<Notification>` — throws `NotFoundException` if missing/not owned.
  - `NotificationsService.markAllRead(userId: string): Promise<void>`
  - `NotificationsService.remove(id: string, userId: string): Promise<void>` — throws `NotFoundException` if missing/not owned.

> **Realtime dependency note:** if plan 10 (Realtime) has not been executed yet at the time you run this task, `../realtime/realtime.service` will not resolve. In that case, create a temporary local stub at that exact path with just the one method this plan calls (`emitNotificationNew(userId: string, notification: unknown): void {}`), so the import compiles; delete the stub once plan 10 lands (its real `RealtimeService` will have the same method signature, so nothing else in this plan needs to change).

- [ ] **Step 1: Write the failing test**

`api/src/modules/notifications/notifications.service.spec.ts`:
```ts
import { NotFoundException } from "@nestjs/common";
import { plainToInstance } from "class-transformer";
import { NotificationsQueryDto } from "./dto/notifications-query.dto";
import { NotificationsRepository } from "./notifications.repository";
import { NotificationsService } from "./notifications.service";
import { RealtimeService } from "../realtime/realtime.service";

function repoMock() {
  return {
    create: jest.fn(),
    findManyForUser: jest.fn(),
    countForUser: jest.fn(),
    markRead: jest.fn(),
    markAllRead: jest.fn(),
    remove: jest.fn(),
  };
}

describe("NotificationsService", () => {
  it("creates a notification and emits notification:new via RealtimeService", async () => {
    const repo = repoMock();
    const notification = { id: "n1", user_id: "u1" };
    repo.create.mockResolvedValue(notification);
    const realtime = { emitNotificationNew: jest.fn() } as unknown as RealtimeService;
    const service = new NotificationsService(repo as unknown as NotificationsRepository, realtime);

    const result = await service.create({
      userId: "u1",
      organizationId: "org1",
      type: "GENERIC",
      title: "Hi",
      body: "Body",
    });

    expect(repo.create).toHaveBeenCalledWith({
      userId: "u1",
      organizationId: "org1",
      type: "GENERIC",
      title: "Hi",
      body: "Body",
      payload: undefined,
    });
    expect(result).toBe(notification);
    expect(realtime.emitNotificationNew).toHaveBeenCalledWith("u1", notification);
  });

  it("does not throw when RealtimeService is not injected (Realtime module not yet built)", async () => {
    const repo = repoMock();
    repo.create.mockResolvedValue({ id: "n1", user_id: "u1" });
    const service = new NotificationsService(repo as unknown as NotificationsRepository, undefined);

    await expect(
      service.create({
        userId: "u1",
        organizationId: null,
        type: "GENERIC",
        title: "Hi",
        body: "Body",
      }),
    ).resolves.toEqual({ id: "n1", user_id: "u1" });
  });

  it("passes unreadOnly=true to the repository when ?unread=1, and computes meta", async () => {
    const repo = repoMock();
    repo.findManyForUser.mockResolvedValue([{ id: "n1" }]);
    repo.countForUser.mockResolvedValue(1);
    const service = new NotificationsService(repo as unknown as NotificationsRepository);

    const query = plainToInstance(NotificationsQueryDto, { unread: "1", page: "2", limit: "10" });
    const page = await service.listForUser("u1", query);

    expect(repo.findManyForUser).toHaveBeenCalledWith("u1", { unreadOnly: true, skip: 10, take: 10 });
    expect(repo.countForUser).toHaveBeenCalledWith("u1", { unreadOnly: true });
    expect(page).toEqual({ data: [{ id: "n1" }], meta: { total: 1, page: 2, limit: 10 } });
  });

  it("passes unreadOnly=false when ?unread is absent", async () => {
    const repo = repoMock();
    repo.findManyForUser.mockResolvedValue([]);
    repo.countForUser.mockResolvedValue(0);
    const service = new NotificationsService(repo as unknown as NotificationsRepository);

    const query = plainToInstance(NotificationsQueryDto, {});
    await service.listForUser("u1", query);

    expect(repo.findManyForUser).toHaveBeenCalledWith("u1", { unreadOnly: false, skip: 0, take: 20 });
    expect(repo.countForUser).toHaveBeenCalledWith("u1", { unreadOnly: false });
  });

  it("throws NotFoundException when marking a missing/non-owned notification as read", async () => {
    const repo = repoMock();
    repo.markRead.mockResolvedValue(null);
    const service = new NotificationsService(repo as unknown as NotificationsRepository);

    await expect(service.markRead("missing", "u1")).rejects.toThrow(NotFoundException);
  });

  it("throws NotFoundException when removing a missing/non-owned notification", async () => {
    const repo = repoMock();
    repo.remove.mockResolvedValue(false);
    const service = new NotificationsService(repo as unknown as NotificationsRepository);

    await expect(service.remove("missing", "u1")).rejects.toThrow(NotFoundException);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- notifications.service`
Expected: FAIL — cannot find module `./notifications.service`.

- [ ] **Step 3: Write the implementation**

`api/src/modules/notifications/notifications.service.ts`:
```ts
import { Injectable, NotFoundException, Optional } from "@nestjs/common";
import { Notification, NotificationType, Prisma } from "@prisma/client";
import { RealtimeService } from "../realtime/realtime.service";
import { NotificationsQueryDto } from "./dto/notifications-query.dto";
import { NotificationsRepository } from "./notifications.repository";

export interface CreateNotificationInput {
  userId: string;
  organizationId: string | null;
  type: NotificationType;
  title: string;
  body: string;
  payload?: unknown;
}

export interface NotificationsPage {
  data: Notification[];
  meta: { total: number; page: number; limit: number };
}

@Injectable()
export class NotificationsService {
  constructor(
    private readonly repo: NotificationsRepository,
    @Optional() private readonly realtime?: RealtimeService,
  ) {}

  async create(input: CreateNotificationInput): Promise<Notification> {
    const notification = await this.repo.create({
      userId: input.userId,
      organizationId: input.organizationId,
      type: input.type,
      title: input.title,
      body: input.body,
      // Json columns are the one legitimate unknown → structured-value boundary;
      // narrowed to Prisma's own input type rather than `any`.
      payload: input.payload as Prisma.InputJsonValue | undefined,
    });
    this.realtime?.emitNotificationNew(input.userId, notification);
    return notification;
  }

  async listForUser(userId: string, query: NotificationsQueryDto): Promise<NotificationsPage> {
    const unreadOnly = query.unread === "1";
    const [data, total] = await Promise.all([
      this.repo.findManyForUser(userId, { unreadOnly, skip: query.skip, take: query.limitValue }),
      this.repo.countForUser(userId, { unreadOnly }),
    ]);
    return { data, meta: { total, page: query.pageValue, limit: query.limitValue } };
  }

  async markRead(id: string, userId: string): Promise<Notification> {
    const updated = await this.repo.markRead(id, userId);
    if (!updated) {
      throw new NotFoundException("Notification not found");
    }
    return updated;
  }

  async markAllRead(userId: string): Promise<void> {
    await this.repo.markAllRead(userId);
  }

  async remove(id: string, userId: string): Promise<void> {
    const removed = await this.repo.remove(id, userId);
    if (!removed) {
      throw new NotFoundException("Notification not found");
    }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- notifications.service`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add src/modules/notifications/notifications.service.ts src/modules/notifications/notifications.service.spec.ts
git commit -m "feat(api): add NotificationsService (create+emit, list, read, delete)"
```

---

## Task 4: `NotificationsController` + `NotificationsModule` + wire into `AppModule`

**Files:**
- Create: `api/src/modules/notifications/notifications.controller.ts`
- Test: `api/src/modules/notifications/notifications.controller.spec.ts`
- Create: `api/src/modules/notifications/notifications.module.ts`
- Modify: `api/src/app.module.ts`

**Interfaces:**
- Consumes: `NotificationsService` (Task 3), `CurrentUser` decorator (`src/common/decorators/current-user.decorator.ts`), `Audit` decorator (`src/common/interceptors/audit.interceptor.ts`), `AccessTokenPayload` (`src/modules/auth/auth.types.ts`), `RealtimeModule` (`src/modules/realtime/realtime.module.ts`, plan 10 — see note below).
- Produces: `GET /api/notifications`, `POST /api/notifications/:id/read`, `POST /api/notifications/read-all`, `DELETE /api/notifications/:id`.

> **RealtimeModule wiring note:** if plan 10 has not landed yet, remove `RealtimeModule` from `NotificationsModule`'s `imports` (and its import line) for now — `NotificationsService`'s `@Optional() realtime` will simply resolve to `undefined` at runtime (every call site is already guarded, Task 3). Re-add the import once plan 10 exists; no other file needs to change.

- [ ] **Step 1: Write the failing test**

`api/src/modules/notifications/notifications.controller.spec.ts`:
```ts
import { NotificationsController } from "./notifications.controller";
import { NotificationsService } from "./notifications.service";
import { NotificationsQueryDto } from "./dto/notifications-query.dto";
import { AccessTokenPayload } from "../auth/auth.types";

function user(): AccessTokenPayload {
  return {
    sub: "u1",
    email: "a@b.ro",
    role: "AGENT",
    organization_id: "org1",
    sid: "s1",
    type: "access",
    iat: 0,
    exp: 0,
  };
}

function serviceMock() {
  return {
    listForUser: jest.fn(),
    markRead: jest.fn(),
    markAllRead: jest.fn(),
    remove: jest.fn(),
  };
}

describe("NotificationsController", () => {
  it("delegates GET / to notifications.listForUser scoped to the caller", async () => {
    const service = serviceMock();
    const page = { data: [], meta: { total: 0, page: 1, limit: 20 } };
    service.listForUser.mockResolvedValue(page);
    const controller = new NotificationsController(service as unknown as NotificationsService);
    const query = new NotificationsQueryDto();

    const result = await controller.list(user(), query);

    expect(service.listForUser).toHaveBeenCalledWith("u1", query);
    expect(result).toBe(page);
  });

  it("delegates POST /:id/read to notifications.markRead scoped to the caller", async () => {
    const service = serviceMock();
    const notification = { id: "n1" };
    service.markRead.mockResolvedValue(notification);
    const controller = new NotificationsController(service as unknown as NotificationsService);

    const result = await controller.markRead("n1", user());

    expect(service.markRead).toHaveBeenCalledWith("n1", "u1");
    expect(result).toBe(notification);
  });

  it("delegates POST /read-all to notifications.markAllRead scoped to the caller", async () => {
    const service = serviceMock();
    service.markAllRead.mockResolvedValue(undefined);
    const controller = new NotificationsController(service as unknown as NotificationsService);

    await controller.markAllRead(user());

    expect(service.markAllRead).toHaveBeenCalledWith("u1");
  });

  it("delegates DELETE /:id to notifications.remove scoped to the caller", async () => {
    const service = serviceMock();
    service.remove.mockResolvedValue(undefined);
    const controller = new NotificationsController(service as unknown as NotificationsService);

    await controller.remove("n1", user());

    expect(service.remove).toHaveBeenCalledWith("n1", "u1");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- notifications.controller`
Expected: FAIL — cannot find module `./notifications.controller`.

- [ ] **Step 3: Write the implementation**

`api/src/modules/notifications/notifications.controller.ts`:
```ts
import { Controller, Delete, Get, HttpCode, Param, Post, Query } from "@nestjs/common";
import { Notification } from "@prisma/client";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Audit } from "../../common/interceptors/audit.interceptor";
import { AccessTokenPayload } from "../auth/auth.types";
import { NotificationsQueryDto } from "./dto/notifications-query.dto";
import { NotificationsPage, NotificationsService } from "./notifications.service";

@Controller("notifications")
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(
    @CurrentUser() user: AccessTokenPayload,
    @Query() query: NotificationsQueryDto,
  ): Promise<NotificationsPage> {
    return this.notifications.listForUser(user.sub, query);
  }

  @Post(":id/read")
  @HttpCode(200)
  @Audit({ action: "notification.mark_read", entity: "Notification" })
  markRead(
    @Param("id") id: string,
    @CurrentUser() user: AccessTokenPayload,
  ): Promise<Notification> {
    return this.notifications.markRead(id, user.sub);
  }

  @Post("read-all")
  @HttpCode(204)
  @Audit({ action: "notification.mark_all_read", entity: "Notification" })
  async markAllRead(@CurrentUser() user: AccessTokenPayload): Promise<void> {
    await this.notifications.markAllRead(user.sub);
  }

  @Delete(":id")
  @HttpCode(204)
  @Audit({ action: "notification.delete", entity: "Notification" })
  async remove(@Param("id") id: string, @CurrentUser() user: AccessTokenPayload): Promise<void> {
    await this.notifications.remove(id, user.sub);
  }
}
```

`api/src/modules/notifications/notifications.module.ts`:
```ts
import { Module } from "@nestjs/common";
import { RealtimeModule } from "../realtime/realtime.module";
import { NotificationsController } from "./notifications.controller";
import { NotificationsRepository } from "./notifications.repository";
import { NotificationsService } from "./notifications.service";

@Module({
  imports: [RealtimeModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, NotificationsRepository],
  exports: [NotificationsService],
})
export class NotificationsModule {}
```

Modify `api/src/app.module.ts` — add the import and register `NotificationsModule`:
```ts
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { AppController } from "./app.controller";
import { AppService } from "./app.service";
import { HttpExceptionFilter } from "./common/filters/http-exception.filter";
import { AuthModule } from "./modules/auth/auth.module";
import { JwtAccessGuard } from "./modules/auth/guards/jwt-access.guard";
import { NotificationsModule } from "./modules/notifications/notifications.module";
import { PrismaModule } from "./prisma/prisma.module";

@Module({
  imports: [
    // Loads .env and exposes ConfigService app-wide. Feature modules
    // (auth, listings, …) get added here in later phases.
    ConfigModule.forRoot({ isGlobal: true }),
    PrismaModule,
    AuthModule,
    NotificationsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: JwtAccessGuard },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- notifications.controller`
Expected: PASS (4 tests).

Also run: `npm run build`
Expected: build succeeds (confirms `AppModule` wiring and `RealtimeModule`/stub import resolve).

- [ ] **Step 5: Commit**

```bash
git add src/modules/notifications/notifications.controller.ts src/modules/notifications/notifications.controller.spec.ts src/modules/notifications/notifications.module.ts src/app.module.ts
git commit -m "feat(api): add NotificationsController/Module and wire /api/notifications into AppModule"
```

---

## Task 5: End-to-end notifications flow test

**Files:**
- Create: `api/test/notifications.e2e-spec.ts`

**Interfaces:**
- Consumes: the full app via `AppModule`, `PrismaService`, `CryptoService`, Supertest. Creates two isolated fixture users (`e2e-notifications@demo.ro` owning the notifications under test, `e2e-notifications-other@demo.ro` owning a decoy notification used to prove cross-user 404s) and cleans them up afterward.

**Prerequisite:** DB is up (`docker compose up -d`) and migrated (the foundation plan's `Notification` model/migration must already be applied).

- [ ] **Step 1: Write the e2e suite**

`api/test/notifications.e2e-spec.ts`:
```ts
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import * as cookieParser from "cookie-parser";
import * as request from "supertest";
import { AppModule } from "../src/app.module";
import { CryptoService } from "../src/common/services/crypto.service";
import { PrismaService } from "../src/prisma/prisma.service";

const EMAIL = "e2e-notifications@demo.ro";
const OTHER_EMAIL = "e2e-notifications-other@demo.ro";
const PASSWORD = "Password123!";

describe("Notifications (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let userId: string;
  let otherUserId: string;
  let accessToken: string;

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

    const user = await prisma.user.upsert({
      where: { email: EMAIL },
      update: { passwordHash, status: "ACTIVE" },
      create: {
        email: EMAIL,
        passwordHash,
        firstName: "Notif",
        lastName: "Owner",
        avatarInitials: "NO",
        role: "AGENT",
        status: "ACTIVE",
        organization_id: null,
      },
    });
    userId = user.id;

    const other = await prisma.user.upsert({
      where: { email: OTHER_EMAIL },
      update: { passwordHash, status: "ACTIVE" },
      create: {
        email: OTHER_EMAIL,
        passwordHash,
        firstName: "Notif",
        lastName: "Other",
        avatarInitials: "NX",
        role: "AGENT",
        status: "ACTIVE",
        organization_id: null,
      },
    });
    otherUserId = other.id;
  });

  afterAll(async () => {
    await prisma.notification.deleteMany({ where: { user_id: { in: [userId, otherUserId] } } });
    await prisma.userSession.deleteMany({ where: { user_id: { in: [userId, otherUserId] } } });
    await prisma.refreshToken.deleteMany({ where: { user_id: { in: [userId, otherUserId] } } });
    await prisma.user.deleteMany({ where: { id: { in: [userId, otherUserId] } } });
    await app.close();
  });

  beforeEach(async () => {
    await prisma.notification.deleteMany({ where: { user_id: { in: [userId, otherUserId] } } });
    await prisma.userSession.deleteMany({ where: { user_id: userId } });
    await prisma.refreshToken.deleteMany({ where: { user_id: userId } });

    const login = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: EMAIL, password: PASSWORD });
    accessToken = login.body.token as string;

    await prisma.notification.createMany({
      data: [
        {
          user_id: userId,
          organization_id: null,
          type: "GENERIC",
          title: "First",
          body: "b1",
          readAt: new Date(),
        },
        {
          user_id: userId,
          organization_id: null,
          type: "LISTING_APPROVED",
          title: "Second",
          body: "b2",
        },
        {
          user_id: userId,
          organization_id: null,
          type: "LISTING_PUBLISHED",
          title: "Third",
          body: "b3",
        },
      ],
    });
    await prisma.notification.create({
      data: { user_id: otherUserId, organization_id: null, type: "GENERIC", title: "Not mine", body: "b4" },
    });
  });

  it("returns only the caller's notifications with a data/meta envelope", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/notifications")
      .set("Authorization", `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.meta).toEqual({ total: 3, page: 1, limit: 20 });
    expect(res.body.data).toHaveLength(3);
    expect(
      res.body.data.every((n: { user_id: string }) => n.user_id === userId),
    ).toBe(true);
  });

  it("filters to unread only with ?unread=1", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/notifications?unread=1")
      .set("Authorization", `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.meta.total).toBe(2);
    expect(res.body.data).toHaveLength(2);
    expect(
      res.body.data.every((n: { readAt: string | null }) => n.readAt === null),
    ).toBe(true);
  });

  it("marks a single notification read and returns it raw (not enveloped)", async () => {
    const list = await request(app.getHttpServer())
      .get("/api/notifications?unread=1")
      .set("Authorization", `Bearer ${accessToken}`);
    const target = list.body.data[0].id as string;

    const res = await request(app.getHttpServer())
      .post(`/api/notifications/${target}/read`)
      .set("Authorization", `Bearer ${accessToken}`);

    expect(res.status).toBe(200);
    expect(res.body.id).toBe(target);
    expect(res.body.readAt).not.toBeNull();
  });

  it("returns 404 when marking another user's notification as read", async () => {
    const other = await prisma.notification.findFirstOrThrow({ where: { user_id: otherUserId } });

    const res = await request(app.getHttpServer())
      .post(`/api/notifications/${other.id}/read`)
      .set("Authorization", `Bearer ${accessToken}`);

    expect(res.status).toBe(404);
  });

  it("marks all notifications read", async () => {
    const before = await request(app.getHttpServer())
      .get("/api/notifications?unread=1")
      .set("Authorization", `Bearer ${accessToken}`);
    expect(before.body.meta.total).toBe(2);

    const markAll = await request(app.getHttpServer())
      .post("/api/notifications/read-all")
      .set("Authorization", `Bearer ${accessToken}`);
    expect(markAll.status).toBe(204);

    const after = await request(app.getHttpServer())
      .get("/api/notifications?unread=1")
      .set("Authorization", `Bearer ${accessToken}`);
    expect(after.body.meta.total).toBe(0);
  });

  it("deletes a notification", async () => {
    const list = await request(app.getHttpServer())
      .get("/api/notifications")
      .set("Authorization", `Bearer ${accessToken}`);
    const target = list.body.data[0].id as string;

    const del = await request(app.getHttpServer())
      .delete(`/api/notifications/${target}`)
      .set("Authorization", `Bearer ${accessToken}`);
    expect(del.status).toBe(204);

    const after = await request(app.getHttpServer())
      .get("/api/notifications")
      .set("Authorization", `Bearer ${accessToken}`);
    expect(after.body.meta.total).toBe(2);
    expect(
      after.body.data.find((n: { id: string }) => n.id === target),
    ).toBeUndefined();
  });

  it("rejects an unauthenticated request", async () => {
    const res = await request(app.getHttpServer()).get("/api/notifications");
    expect(res.status).toBe(401);
  });
});
```

- [ ] **Step 2: Run the e2e suite**

Run: `npm run test:e2e -- notifications`
Expected: PASS (7 tests). If Jest reports open handles, that is the DB pool closing after `app.close()` and is harmless; add `--forceExit` if needed.

- [ ] **Step 3: Commit**

```bash
git add test/notifications.e2e-spec.ts
git commit -m "test(api): add end-to-end notifications flow coverage"
```
