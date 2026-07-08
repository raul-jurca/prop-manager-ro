# Auth Login Slice Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a working `POST /api/auth/login` (plus session-override, refresh rotation, logout, and a global session-checking guard) against a real Dockerized PostgreSQL, seeded with users.

**Architecture:** NestJS feature module `auth` backed by Prisma. Login validates credentials with bcrypt and enforces a single active `UserSession`; a second login returns `409 ACTIVE_SESSION_EXISTS` with a `confirmToken` that `POST /confirm-session-override` consumes. Refresh tokens are JWTs delivered as httpOnly cookies, stored bcrypt-hashed, and rotated on every `/refresh`. A global `JwtAccessGuard` re-checks `UserSession.isActive` on every request.

**Tech Stack:** NestJS 11, Prisma + PostgreSQL 16 (Docker), `@nestjs/jwt` + `passport-jwt`, `bcrypt`, `cookie-parser`, Jest + Supertest.

## Global Constraints

- Every route is under the global prefix `/api` (already set in `src/main.ts`) — controller path `auth` ⇒ `/api/auth/*`.
- `AuthSession` response body is **exactly** `{ token: string; expiresAt: string /* ISO */ }`, returned raw (no `{ data }` envelope). Source: `api/CLAUDE.md` §3, §9.
- Access token: secret `JWT_ACCESS_SECRET`, TTL `JWT_ACCESS_EXPIRES` (`15m`). Payload: `{ sub, email, role, organization_id, sid, type: "access", iat, exp }`.
- Refresh token: secret `JWT_REFRESH_SECRET`, TTL `JWT_REFRESH_EXPIRES` (`7d`). Stored as `bcrypt(token)` in `RefreshToken.tokenHash`.
- Passwords hashed with bcrypt cost 12; refresh/confirm tokens hashed with bcrypt cost 10. Never store or return plaintext. Never return `passwordHash` / `tokenHash`.
- Session-terminated response is **exactly** HTTP `401` with body `{ "message": "SESSION_TERMINATED" }` — no envelope, no extra fields.
- Enum string values must match `api/CLAUDE.md` §2 verbatim (`Role`, `UserStatus`, `OrgStatus`, `OrgPlan`, `LegalForm`, `BillingStatus`, `MfaMethod`, `DeviceType`).
- `organization_id` is read from the JWT, never from body/query/header (this slice does not add tenant filtering yet, but must not violate the rule).
- No `any` — use `unknown` + narrowing. Validate all DTOs with `class-validator`; `ValidationPipe` already runs with `whitelist: true, forbidNonWhitelisted: true`.
- DB changes only via `prisma migrate`. Multi-row mutations wrapped in `prisma.$transaction`.
- Deferred and explicitly **out of scope**: password reset, Socket.io `session:terminated` emit, CASL, audit/tenant interceptors, all other business modules, and `User`/`Organization` relations to models not built here.

---

## File Structure

```
api/
├── docker-compose.yml                              # Task 1 (create)
├── .env                                            # Task 1 (create from .env.example)
├── package.json                                    # Tasks 2,3 (modify: deps + scripts)
├── prisma/
│   ├── schema.prisma                               # Task 2 (create)
│   ├── migrations/                                 # Task 2 (generated)
│   └── seed.ts                                     # Task 3 (create)
├── src/
│   ├── main.ts                                     # Task 10 (modify: cookie-parser)
│   ├── app.module.ts                               # Tasks 2,6,8,10 (modify: imports/global providers)
│   ├── prisma/
│   │   ├── prisma.module.ts                        # Task 2 (create)
│   │   └── prisma.service.ts                       # Task 2 (create)
│   ├── common/
│   │   ├── services/crypto.service.ts              # Task 4 (create)
│   │   ├── decorators/public.decorator.ts          # Task 6 (create)
│   │   ├── decorators/current-user.decorator.ts    # Task 6 (create)
│   │   └── filters/http-exception.filter.ts        # Task 6 (create)
│   └── modules/auth/
│       ├── auth.types.ts                           # Task 5 (create)
│       ├── token.service.ts                        # Task 5 (create)
│       ├── session.service.ts                      # Task 7 (create)
│       ├── strategies/jwt-access.strategy.ts       # Task 8 (create)
│       ├── guards/jwt-access.guard.ts              # Task 8 (create)
│       ├── dto/login.dto.ts                        # Task 9 (create)
│       ├── dto/confirm-override.dto.ts             # Task 9 (create)
│       ├── auth.service.ts                         # Task 9 (create)
│       ├── auth.controller.ts                      # Task 10 (create)
│       └── auth.module.ts                          # Task 10 (create)
└── test/
    └── auth.e2e-spec.ts                            # Task 11 (create)
```

---

## Task 1: Docker PostgreSQL

**Files:**
- Create: `api/docker-compose.yml`
- Create: `api/.env` (copy of `.env.example`)

**Interfaces:**
- Consumes: `DATABASE_URL` from `.env.example` (`postgresql://pms:pass@localhost:5432/pms?schema=public`).
- Produces: a reachable Postgres at `localhost:5432` with db `pms`, user `pms`, password `pass`.

- [ ] **Step 1: Create the compose file**

`api/docker-compose.yml`:
```yaml
services:
  db:
    image: postgres:16
    container_name: pms-db
    restart: unless-stopped
    environment:
      POSTGRES_USER: pms
      POSTGRES_PASSWORD: pass
      POSTGRES_DB: pms
    ports:
      - "5432:5432"
    volumes:
      - pms-pgdata:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U pms -d pms"]
      interval: 5s
      timeout: 5s
      retries: 5

volumes:
  pms-pgdata:
```

- [ ] **Step 2: Create the local env file**

Run: `cp .env.example .env`
(The default `DATABASE_URL` already matches the compose credentials.)

- [ ] **Step 3: Start the database**

Run: `docker compose up -d`
Expected: `Container pms-db  Started`.

- [ ] **Step 4: Verify it is reachable and healthy**

Run: `docker compose exec db pg_isready -U pms -d pms`
Expected: `/var/run/postgresql:5432 - accepting connections`

- [ ] **Step 5: Commit**

```bash
git add docker-compose.yml
git commit -m "chore(api): add Dockerized PostgreSQL for local dev"
```
(Do not commit `.env` — it is gitignored.)

---

## Task 2: Prisma bootstrap (deps, schema, PrismaService, migration)

**Files:**
- Modify: `api/package.json` (dependencies + scripts)
- Create: `api/prisma/schema.prisma`
- Create: `api/src/prisma/prisma.service.ts`
- Create: `api/src/prisma/prisma.module.ts`
- Modify: `api/src/app.module.ts` (import `PrismaModule`)

**Interfaces:**
- Produces: `PrismaService` (extends `PrismaClient`, connects on init) exported by a global `PrismaModule`; Prisma models `Organization`, `User`, `UserSession`, `RefreshToken` and enums `Role`, `UserStatus`, `MfaMethod`, `OrgStatus`, `OrgPlan`, `LegalForm`, `BillingStatus`, `DeviceType`.

- [ ] **Step 1: Install dependencies**

Run:
```bash
npm install @prisma/client @nestjs/jwt @nestjs/passport passport passport-jwt bcrypt cookie-parser
npm install -D prisma @types/passport-jwt @types/bcrypt @types/cookie-parser
```
Expected: installs succeed; `package.json` gains the packages.

- [ ] **Step 2: Add Prisma scripts to `package.json`**

Add to the `"scripts"` block:
```json
"db:up": "docker compose up -d",
"prisma:generate": "prisma generate",
"prisma:migrate": "prisma migrate dev",
"prisma:seed": "prisma db seed"
```
Add a top-level `"prisma"` block (sibling of `"scripts"`):
```json
"prisma": {
  "seed": "ts-node prisma/seed.ts"
}
```

- [ ] **Step 3: Write the schema**

`api/prisma/schema.prisma`:
```prisma
generator client {
  provider = "prisma-client-js"
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

enum Role {
  SYSTEM_ADMINISTRATOR
  ORG_ADMIN
  PUBLISHING_MANAGER
  AGENT
  OWNER
  DEVELOPER
}

enum UserStatus { ACTIVE INACTIVE INVITED REMOVED }
enum MfaMethod  { email phone }

enum OrgStatus     { ACTIVE SUSPENDED PENDING }
enum OrgPlan       { Basic Pro Enterprise }
enum LegalForm     { SRL SA PFA SNC RA Other }
enum BillingStatus { UP_TO_DATE OVERDUE SUSPENDED }
enum DeviceType    { desktop tablet mobile }

model Organization {
  id                     String        @id @default(cuid())
  name                   String
  cui                    String        @unique
  legalForm              LegalForm
  registrationNumber     String
  address                String
  city                   String
  county                 String
  contactEmail           String
  contactPhone           String
  website                String
  subdomain              String        @unique
  plan                   OrgPlan       @default(Basic)
  maxUsers               Int           @default(100)
  currentUserCount       Int           @default(0)
  maxProperties          Int           @default(-1)
  maxListingsPerProperty Int           @default(50)
  status                 OrgStatus     @default(PENDING)
  billingEmail           String
  renewalDate            DateTime
  billingStatus          BillingStatus @default(UP_TO_DATE)
  internalNotes          String        @default("")
  created_at             DateTime      @default(now())
  updated_at             DateTime      @updatedAt

  users User[]

  @@index([subdomain])
  @@index([status])
}

model User {
  id             String     @id @default(cuid())
  email          String     @unique
  passwordHash   String
  firstName      String
  lastName       String
  phone          String?
  avatarUrl      String?
  avatarInitials String
  role           Role
  status         UserStatus @default(INVITED)
  mfaMethod      MfaMethod  @default(email)
  lastLoginAt    DateTime?
  lastActivityAt DateTime?

  organization_id String?
  organization    Organization? @relation(fields: [organization_id], references: [id], onDelete: Cascade)

  created_at DateTime @default(now())
  updated_at DateTime @updatedAt

  sessions      UserSession[]
  refreshTokens RefreshToken[]

  @@index([organization_id])
  @@index([role])
  @@index([status])
}

model UserSession {
  id               String     @id @default(cuid())
  user_id          String
  user             User       @relation(fields: [user_id], references: [id], onDelete: Cascade)
  organization_id  String?
  deviceType       DeviceType
  browser          String
  os               String
  ipAddress        String
  location         String
  isSuspicious     Boolean    @default(false)
  suspiciousReason String?
  isActive         Boolean    @default(true)
  loginAt          DateTime   @default(now())
  lastActivityAt   DateTime   @default(now())
  terminatedAt     DateTime?

  @@index([user_id])
  @@index([organization_id])
  @@index([isActive])
}

model RefreshToken {
  id           String    @id @default(cuid())
  user_id      String
  user         User      @relation(fields: [user_id], references: [id], onDelete: Cascade)
  tokenHash    String    @unique
  expiresAt    DateTime
  revokedAt    DateTime?
  replacedById String?
  ipAddress    String?
  userAgent    String?
  created_at   DateTime  @default(now())

  @@index([user_id])
  @@index([tokenHash])
}
```

- [ ] **Step 4: Create the PrismaService**

`api/src/prisma/prisma.service.ts`:
```ts
import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
```

- [ ] **Step 5: Create the PrismaModule**

`api/src/prisma/prisma.module.ts`:
```ts
import { Global, Module } from "@nestjs/common";
import { PrismaService } from "./prisma.service";

@Global()
@Module({
  providers: [PrismaService],
  exports: [PrismaService],
})
export class PrismaModule {}
```

- [ ] **Step 6: Register PrismaModule in AppModule**

In `api/src/app.module.ts`, add the import and include it in `imports`:
```ts
import { PrismaModule } from "./prisma/prisma.module";
```
```ts
imports: [
  ConfigModule.forRoot({ isGlobal: true }),
  PrismaModule,
],
```

- [ ] **Step 7: Generate client and run the first migration**

Run: `npx prisma migrate dev --name init_auth`
Expected: creates `prisma/migrations/<ts>_init_auth/`, applies it, prints `Your database is now in sync with your schema.` and generates the client.

- [ ] **Step 8: Verify the app still boots**

Run: `npm run build`
Expected: build succeeds with no type errors.

- [ ] **Step 9: Commit**

```bash
git add package.json package-lock.json prisma/schema.prisma prisma/migrations src/prisma src/app.module.ts
git commit -m "feat(api): add Prisma, auth schema, and first migration"
```

---

## Task 3: Seed script

**Files:**
- Create: `api/prisma/seed.ts`

**Interfaces:**
- Consumes: `PrismaClient`, `bcrypt`.
- Produces: one `ACTIVE` Organization and 5 users (one `SYSTEM_ADMINISTRATOR` with `organization_id = null`, plus `ORG_ADMIN`, `PUBLISHING_MANAGER`, `AGENT`, `OWNER` in the org), all with password `Password123!`.

- [ ] **Step 1: Write the seed**

`api/prisma/seed.ts`:
```ts
import { PrismaClient, Role, UserStatus } from "@prisma/client";
import * as bcrypt from "bcrypt";

const prisma = new PrismaClient();

const DEV_PASSWORD = "Password123!";

async function main(): Promise<void> {
  const passwordHash = await bcrypt.hash(DEV_PASSWORD, 12);

  const org = await prisma.organization.upsert({
    where: { subdomain: "demo" },
    update: {},
    create: {
      name: "Demo Rentals SRL",
      cui: "RO12345678",
      legalForm: "SRL",
      registrationNumber: "J40/1234/2020",
      address: "Str. Exemplu 1",
      city: "Bucharest",
      county: "Bucharest",
      contactEmail: "contact@demo.ro",
      contactPhone: "+40700000000",
      website: "https://demo.ro",
      subdomain: "demo",
      plan: "Basic",
      status: "ACTIVE",
      billingEmail: "billing@demo.ro",
      renewalDate: new Date("2027-01-01T00:00:00.000Z"),
    },
  });

  const users: Array<{ email: string; role: Role; firstName: string; lastName: string; orgId: string | null }> = [
    { email: "sysadmin@demo.ro", role: "SYSTEM_ADMINISTRATOR", firstName: "Sys", lastName: "Admin", orgId: null },
    { email: "admin@demo.ro", role: "ORG_ADMIN", firstName: "Org", lastName: "Admin", orgId: org.id },
    { email: "manager@demo.ro", role: "PUBLISHING_MANAGER", firstName: "Pub", lastName: "Manager", orgId: org.id },
    { email: "agent@demo.ro", role: "AGENT", firstName: "Aria", lastName: "Agent", orgId: org.id },
    { email: "owner@demo.ro", role: "OWNER", firstName: "Owen", lastName: "Owner", orgId: org.id },
  ];

  for (const u of users) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: {},
      create: {
        email: u.email,
        passwordHash,
        firstName: u.firstName,
        lastName: u.lastName,
        avatarInitials: `${u.firstName[0]}${u.lastName[0]}`,
        role: u.role,
        status: UserStatus.ACTIVE,
        organization_id: u.orgId,
      },
    });
  }

  const activeInOrg = users.filter((u) => u.orgId === org.id).length;
  await prisma.organization.update({
    where: { id: org.id },
    data: { currentUserCount: activeInOrg },
  });

  console.log(`Seeded org ${org.id} and ${users.length} users. Dev password: ${DEV_PASSWORD}`);
}

main()
  .catch((e: unknown) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => {
    void prisma.$disconnect();
  });
```

- [ ] **Step 2: Run the seed**

Run: `npm run prisma:seed`
Expected: prints `Seeded org <id> and 5 users. Dev password: Password123!`

- [ ] **Step 3: Verify rows exist**

Run: `docker compose exec db psql -U pms -d pms -c "select email, role, status from \"User\" order by role;"`
Expected: 5 rows including `sysadmin@demo.ro | SYSTEM_ADMINISTRATOR | ACTIVE`.

- [ ] **Step 4: Commit**

```bash
git add prisma/seed.ts
git commit -m "feat(api): seed demo organization and users"
```

---

## Task 4: CryptoService

**Files:**
- Create: `api/src/common/services/crypto.service.ts`
- Test: `api/src/common/services/crypto.service.spec.ts`

**Interfaces:**
- Produces: `CryptoService` with
  - `hashPassword(plain: string): Promise<string>` (bcrypt cost 12)
  - `comparePassword(plain: string, hash: string): Promise<boolean>`
  - `hashToken(raw: string): Promise<string>` (bcrypt cost 10)
  - `compareToken(raw: string, hash: string): Promise<boolean>`

- [ ] **Step 1: Write the failing test**

`api/src/common/services/crypto.service.spec.ts`:
```ts
import { CryptoService } from "./crypto.service";

describe("CryptoService", () => {
  const crypto = new CryptoService();

  it("hashes a password and verifies the correct one", async () => {
    const hash = await crypto.hashPassword("Password123!");
    expect(hash).not.toBe("Password123!");
    expect(await crypto.comparePassword("Password123!", hash)).toBe(true);
  });

  it("rejects a wrong password", async () => {
    const hash = await crypto.hashPassword("Password123!");
    expect(await crypto.comparePassword("wrong", hash)).toBe(false);
  });

  it("hashes and verifies a token", async () => {
    const hash = await crypto.hashToken("some.jwt.token");
    expect(await crypto.compareToken("some.jwt.token", hash)).toBe(true);
    expect(await crypto.compareToken("tampered", hash)).toBe(false);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- crypto.service`
Expected: FAIL — cannot find module `./crypto.service`.

- [ ] **Step 3: Write the implementation**

`api/src/common/services/crypto.service.ts`:
```ts
import { Injectable } from "@nestjs/common";
import * as bcrypt from "bcrypt";

const PASSWORD_ROUNDS = 12;
const TOKEN_ROUNDS = 10;

@Injectable()
export class CryptoService {
  hashPassword(plain: string): Promise<string> {
    return bcrypt.hash(plain, PASSWORD_ROUNDS);
  }

  comparePassword(plain: string, hash: string): Promise<boolean> {
    return bcrypt.compare(plain, hash);
  }

  hashToken(raw: string): Promise<string> {
    return bcrypt.hash(raw, TOKEN_ROUNDS);
  }

  compareToken(raw: string, hash: string): Promise<boolean> {
    return bcrypt.compare(raw, hash);
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- crypto.service`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/common/services/crypto.service.ts src/common/services/crypto.service.spec.ts
git commit -m "feat(api): add CryptoService for bcrypt hashing"
```

---

## Task 5: Auth types + TokenService

**Files:**
- Create: `api/src/modules/auth/auth.types.ts`
- Create: `api/src/modules/auth/token.service.ts`
- Test: `api/src/modules/auth/token.service.spec.ts`

**Interfaces:**
- Consumes: `JwtService` (from `@nestjs/jwt`), `ConfigService`.
- Produces:
  - `AccessTokenPayload = { sub: string; email: string; role: Role; organization_id: string | null; sid: string; type: "access"; iat: number; exp: number }`
  - `RefreshTokenPayload = { sub: string; sid: string; jti: string; type: "refresh"; iat: number; exp: number }`
  - `AuthSession = { token: string; expiresAt: string }`
  - `TokenService`:
    - `signAccess(input: { sub: string; email: string; role: Role; organization_id: string | null; sid: string }): Promise<AuthSession>`
    - `signRefresh(input: { sub: string; sid: string; jti: string }): Promise<{ token: string; expiresAt: Date }>`
    - `verifyRefresh(token: string): Promise<RefreshTokenPayload>`
    - `signConfirm(sub: string): Promise<string>`
    - `verifyConfirm(token: string): Promise<{ sub: string }>`

- [ ] **Step 1: Write the types**

`api/src/modules/auth/auth.types.ts`:
```ts
import { Role } from "@prisma/client";

export interface AccessTokenPayload {
  sub: string;
  email: string;
  role: Role;
  organization_id: string | null;
  sid: string;
  type: "access";
  iat: number;
  exp: number;
}

export interface RefreshTokenPayload {
  sub: string;
  sid: string;
  jti: string;
  type: "refresh";
  iat: number;
  exp: number;
}

export interface ConfirmTokenPayload {
  sub: string;
  type: "session-override";
  iat: number;
  exp: number;
}

export interface AuthSession {
  token: string;
  expiresAt: string;
}
```

- [ ] **Step 2: Write the failing test**

`api/src/modules/auth/token.service.spec.ts`:
```ts
import { ConfigService } from "@nestjs/config";
import { JwtModule, JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";
import { TokenService } from "./token.service";
import { AccessTokenPayload } from "./auth.types";

const CONFIG: Record<string, string> = {
  JWT_ACCESS_SECRET: "access-secret-".padEnd(64, "a"),
  JWT_REFRESH_SECRET: "refresh-secret-".padEnd(64, "b"),
  JWT_ACCESS_EXPIRES: "15m",
  JWT_REFRESH_EXPIRES: "7d",
};

describe("TokenService", () => {
  let service: TokenService;
  let jwt: JwtService;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      providers: [
        TokenService,
        { provide: ConfigService, useValue: { getOrThrow: (k: string) => CONFIG[k] } },
      ],
    }).compile();
    service = moduleRef.get(TokenService);
    jwt = moduleRef.get(JwtService);
  });

  it("signs an access token with the contract payload shape", async () => {
    const { token, expiresAt } = await service.signAccess({
      sub: "u1",
      email: "a@b.ro",
      role: "AGENT",
      organization_id: "org1",
      sid: "s1",
    });
    const decoded = jwt.decode(token) as AccessTokenPayload;
    expect(decoded.sub).toBe("u1");
    expect(decoded.role).toBe("AGENT");
    expect(decoded.organization_id).toBe("org1");
    expect(decoded.sid).toBe("s1");
    expect(decoded.type).toBe("access");
    expect(new Date(expiresAt).getTime()).toBe(decoded.exp * 1000);
  });

  it("round-trips a confirm token and rejects a tampered one", async () => {
    const token = await service.signConfirm("u1");
    expect((await service.verifyConfirm(token)).sub).toBe("u1");
    await expect(service.verifyConfirm(token + "x")).rejects.toBeDefined();
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npm test -- token.service`
Expected: FAIL — cannot find module `./token.service`.

- [ ] **Step 4: Write the implementation**

`api/src/modules/auth/token.service.ts`:
```ts
import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { Role } from "@prisma/client";
import {
  AccessTokenPayload,
  AuthSession,
  ConfirmTokenPayload,
  RefreshTokenPayload,
} from "./auth.types";

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async signAccess(input: {
    sub: string;
    email: string;
    role: Role;
    organization_id: string | null;
    sid: string;
  }): Promise<AuthSession> {
    const token = await this.jwt.signAsync(
      { ...input, type: "access" },
      {
        secret: this.config.getOrThrow<string>("JWT_ACCESS_SECRET"),
        expiresIn: this.config.getOrThrow<string>("JWT_ACCESS_EXPIRES"),
      },
    );
    const decoded = this.jwt.decode(token) as AccessTokenPayload;
    return { token, expiresAt: new Date(decoded.exp * 1000).toISOString() };
  }

  async signRefresh(input: { sub: string; sid: string; jti: string }): Promise<{
    token: string;
    expiresAt: Date;
  }> {
    const token = await this.jwt.signAsync(
      { ...input, type: "refresh" },
      {
        secret: this.config.getOrThrow<string>("JWT_REFRESH_SECRET"),
        expiresIn: this.config.getOrThrow<string>("JWT_REFRESH_EXPIRES"),
      },
    );
    const decoded = this.jwt.decode(token) as RefreshTokenPayload;
    return { token, expiresAt: new Date(decoded.exp * 1000) };
  }

  verifyRefresh(token: string): Promise<RefreshTokenPayload> {
    return this.jwt.verifyAsync<RefreshTokenPayload>(token, {
      secret: this.config.getOrThrow<string>("JWT_REFRESH_SECRET"),
    });
  }

  async signConfirm(sub: string): Promise<string> {
    return this.jwt.signAsync(
      { sub, type: "session-override" },
      { secret: this.config.getOrThrow<string>("JWT_ACCESS_SECRET"), expiresIn: "5m" },
    );
  }

  async verifyConfirm(token: string): Promise<{ sub: string }> {
    const payload = await this.jwt.verifyAsync<ConfirmTokenPayload>(token, {
      secret: this.config.getOrThrow<string>("JWT_ACCESS_SECRET"),
    });
    if (payload.type !== "session-override") {
      throw new Error("Invalid confirm token type");
    }
    return { sub: payload.sub };
  }
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npm test -- token.service`
Expected: PASS (2 tests).

- [ ] **Step 6: Commit**

```bash
git add src/modules/auth/auth.types.ts src/modules/auth/token.service.ts src/modules/auth/token.service.spec.ts
git commit -m "feat(api): add auth token types and TokenService"
```

---

## Task 6: Common building blocks (decorators + exception filter)

**Files:**
- Create: `api/src/common/decorators/public.decorator.ts`
- Create: `api/src/common/decorators/current-user.decorator.ts`
- Create: `api/src/common/filters/http-exception.filter.ts`
- Test: `api/src/common/filters/http-exception.filter.spec.ts`
- Modify: `api/src/app.module.ts` (register the filter as `APP_FILTER`)

**Interfaces:**
- Produces:
  - `IS_PUBLIC_KEY` constant + `@Public()` decorator.
  - `@CurrentUser()` param decorator returning `req.user` (typed as `AccessTokenPayload`).
  - `HttpExceptionFilter` producing the standard error envelope, with two raw pass-throughs: the login `409` body (`code === "ACTIVE_SESSION_EXISTS"`) and `401 { message: "SESSION_TERMINATED" }`.

- [ ] **Step 1: Write the decorators**

`api/src/common/decorators/public.decorator.ts`:
```ts
import { SetMetadata } from "@nestjs/common";

export const IS_PUBLIC_KEY = "isPublic";
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC_KEY, true);
```

`api/src/common/decorators/current-user.decorator.ts`:
```ts
import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import { Request } from "express";
import { AccessTokenPayload } from "../../modules/auth/auth.types";

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AccessTokenPayload => {
    const request = ctx.switchToHttp().getRequest<Request & { user: AccessTokenPayload }>();
    return request.user;
  },
);
```

- [ ] **Step 2: Write the failing test for the filter**

`api/src/common/filters/http-exception.filter.spec.ts`:
```ts
import { ArgumentsHost, BadRequestException, ConflictException, UnauthorizedException } from "@nestjs/common";
import { HttpExceptionFilter } from "./http-exception.filter";

interface CapturedResponse {
  statusCode: number;
  body: unknown;
}

function hostFor(): { host: ArgumentsHost; captured: CapturedResponse } {
  const captured: CapturedResponse = { statusCode: 0, body: null };
  const res = {
    status(code: number) {
      captured.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      captured.body = payload;
      return this;
    },
  };
  const host = {
    switchToHttp: () => ({ getResponse: () => res, getRequest: () => ({}) }),
  } as unknown as ArgumentsHost;
  return { host, captured };
}

describe("HttpExceptionFilter", () => {
  const filter = new HttpExceptionFilter();

  it("wraps a 400 into the standard envelope", () => {
    const { host, captured } = hostFor();
    filter.catch(new BadRequestException("bad"), host);
    expect(captured.statusCode).toBe(400);
    expect(captured.body).toMatchObject({ statusCode: 400, code: "VALIDATION_ERROR" });
  });

  it("passes SESSION_TERMINATED through raw", () => {
    const { host, captured } = hostFor();
    filter.catch(new UnauthorizedException("SESSION_TERMINATED"), host);
    expect(captured.statusCode).toBe(401);
    expect(captured.body).toEqual({ message: "SESSION_TERMINATED" });
  });

  it("passes the login 409 body through raw", () => {
    const { host, captured } = hostFor();
    filter.catch(
      new ConflictException({ code: "ACTIVE_SESSION_EXISTS", confirmToken: "t", existingSession: {} }),
      host,
    );
    expect(captured.statusCode).toBe(409);
    expect(captured.body).toMatchObject({ code: "ACTIVE_SESSION_EXISTS", confirmToken: "t" });
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npm test -- http-exception.filter`
Expected: FAIL — cannot find module `./http-exception.filter`.

- [ ] **Step 4: Write the filter**

`api/src/common/filters/http-exception.filter.ts`:
```ts
import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from "@nestjs/common";
import { Response } from "express";

const CODE_BY_STATUS: Record<number, string> = {
  400: "VALIDATION_ERROR",
  401: "UNAUTHENTICATED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  422: "CHECKLIST_INCOMPLETE",
};

interface FieldError {
  field: string;
  message: string;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();

    const status =
      exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const payload = exception instanceof HttpException ? exception.getResponse() : null;

    // Raw pass-through: session-terminated (message matched verbatim by the frontend).
    const rawMessage = this.extractMessage(payload);
    if (status === HttpStatus.UNAUTHORIZED && rawMessage === "SESSION_TERMINATED") {
      res.status(401).json({ message: "SESSION_TERMINATED" });
      return;
    }

    // Raw pass-through: login active-session conflict body.
    if (this.isRecord(payload) && payload.code === "ACTIVE_SESSION_EXISTS") {
      res.status(status).json(payload);
      return;
    }

    // Preserve any object payload already carrying a machine `code` (e.g. USER_LIMIT_REACHED).
    if (this.isRecord(payload) && typeof payload.code === "string") {
      res.status(status).json({ statusCode: status, ...payload });
      return;
    }

    const body: {
      statusCode: number;
      code: string;
      message: string;
      errors?: FieldError[];
    } = {
      statusCode: status,
      code: CODE_BY_STATUS[status] ?? "INTERNAL_ERROR",
      message: rawMessage ?? "Internal server error",
    };

    const errors = this.extractFieldErrors(payload);
    if (errors) {
      body.errors = errors;
    }

    res.status(status).json(body);
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
  }

  private extractMessage(payload: unknown): string | undefined {
    if (typeof payload === "string") {
      return payload;
    }
    if (this.isRecord(payload)) {
      const message = payload.message;
      if (typeof message === "string") {
        return message;
      }
      if (Array.isArray(message) && message.length > 0 && typeof message[0] === "string") {
        return message[0];
      }
    }
    return undefined;
  }

  private extractFieldErrors(payload: unknown): FieldError[] | undefined {
    if (this.isRecord(payload) && Array.isArray(payload.message)) {
      return payload.message
        .filter((m): m is string => typeof m === "string")
        .map((m) => ({ field: "", message: m }));
    }
    return undefined;
  }
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npm test -- http-exception.filter`
Expected: PASS (3 tests).

- [ ] **Step 6: Register the filter globally in AppModule**

In `api/src/app.module.ts` add:
```ts
import { APP_FILTER } from "@nestjs/core";
import { HttpExceptionFilter } from "./common/filters/http-exception.filter";
```
and add to `providers`:
```ts
{ provide: APP_FILTER, useClass: HttpExceptionFilter },
```

- [ ] **Step 7: Verify build**

Run: `npm run build`
Expected: build succeeds.

- [ ] **Step 8: Commit**

```bash
git add src/common/decorators src/common/filters src/app.module.ts
git commit -m "feat(api): add Public/CurrentUser decorators and error-envelope filter"
```

---

## Task 7: SessionService

**Files:**
- Create: `api/src/modules/auth/session.service.ts`
- Test: `api/src/modules/auth/session.service.spec.ts`

**Interfaces:**
- Consumes: `PrismaService`, Express `Request`.
- Produces: `SessionService`:
  - `parseUserAgent(ua: string): { deviceType: DeviceType; browser: string; os: string }` (pure, static-usable)
  - `deriveDeviceInfo(req: Request): { deviceType: DeviceType; browser: string; os: string; ipAddress: string; location: string }`
  - `formatDevice(session: { browser: string; os: string; deviceType: DeviceType }): string` → e.g. `"Chrome on Windows · Desktop"`

- [ ] **Step 1: Write the failing test**

`api/src/modules/auth/session.service.spec.ts`:
```ts
import { SessionService } from "./session.service";

describe("SessionService.parseUserAgent", () => {
  const service = new SessionService({} as never);

  it("detects Chrome on Windows desktop", () => {
    const ua =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
    const info = service.parseUserAgent(ua);
    expect(info.deviceType).toBe("desktop");
    expect(info.browser).toBe("Chrome");
    expect(info.os).toBe("Windows");
  });

  it("detects mobile Safari on iPhone", () => {
    const ua =
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148";
    const info = service.parseUserAgent(ua);
    expect(info.deviceType).toBe("mobile");
    expect(info.os).toBe("iOS");
  });

  it("formats the device label", () => {
    expect(service.formatDevice({ browser: "Chrome", os: "Windows", deviceType: "desktop" })).toBe(
      "Chrome on Windows · Desktop",
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- session.service`
Expected: FAIL — cannot find module `./session.service`.

- [ ] **Step 3: Write the implementation**

`api/src/modules/auth/session.service.ts`:
```ts
import { Injectable } from "@nestjs/common";
import { DeviceType, Prisma, UserSession } from "@prisma/client";
import { Request } from "express";
import { PrismaService } from "../../prisma/prisma.service";

interface DeviceInfo {
  deviceType: DeviceType;
  browser: string;
  os: string;
}

@Injectable()
export class SessionService {
  constructor(private readonly prisma: PrismaService) {}

  parseUserAgent(ua: string): DeviceInfo {
    const value = ua || "";
    const deviceType: DeviceType = /tablet|ipad/i.test(value)
      ? "tablet"
      : /mobi|iphone|android/i.test(value)
        ? "mobile"
        : "desktop";

    const browser = /edg/i.test(value)
      ? "Edge"
      : /chrome|crios/i.test(value)
        ? "Chrome"
        : /firefox|fxios/i.test(value)
          ? "Firefox"
          : /safari/i.test(value)
            ? "Safari"
            : "Unknown";

    const os = /windows/i.test(value)
      ? "Windows"
      : /iphone|ipad|ios/i.test(value)
        ? "iOS"
        : /mac os x/i.test(value)
          ? "macOS"
          : /android/i.test(value)
            ? "Android"
            : /linux/i.test(value)
              ? "Linux"
              : "Unknown";

    return { deviceType, browser, os };
  }

  formatDevice(session: DeviceInfo): string {
    const device = session.deviceType.charAt(0).toUpperCase() + session.deviceType.slice(1);
    return `${session.browser} on ${session.os} · ${device}`;
  }

  deriveDeviceInfo(req: Request): DeviceInfo & { ipAddress: string; location: string } {
    const ua = req.headers["user-agent"] ?? "";
    const info = this.parseUserAgent(ua);
    const ipAddress = req.ip ?? "0.0.0.0";
    // Geo-IP resolution is out of scope for this slice.
    return { ...info, ipAddress, location: "Unknown" };
  }

  findActiveByUser(userId: string): Promise<UserSession | null> {
    return this.prisma.userSession.findFirst({
      where: { user_id: userId, isActive: true, terminatedAt: null },
      orderBy: { loginAt: "desc" },
    });
  }

  create(
    tx: Prisma.TransactionClient,
    input: {
      userId: string;
      organizationId: string | null;
      req: Request;
    },
  ): Promise<UserSession> {
    const info = this.deriveDeviceInfo(input.req);
    return tx.userSession.create({
      data: {
        user_id: input.userId,
        organization_id: input.organizationId,
        deviceType: info.deviceType,
        browser: info.browser,
        os: info.os,
        ipAddress: info.ipAddress,
        location: info.location,
      },
    });
  }

  deactivateAllForUser(tx: Prisma.TransactionClient, userId: string): Promise<Prisma.BatchPayload> {
    return tx.userSession.updateMany({
      where: { user_id: userId, isActive: true },
      data: { isActive: false, terminatedAt: new Date() },
    });
  }

  deactivateOne(tx: Prisma.TransactionClient, sessionId: string): Promise<UserSession> {
    return tx.userSession.update({
      where: { id: sessionId },
      data: { isActive: false, terminatedAt: new Date() },
    });
  }

  isActive(sessionId: string): Promise<UserSession | null> {
    return this.prisma.userSession.findFirst({
      where: { id: sessionId, isActive: true, terminatedAt: null },
    });
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- session.service`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add src/modules/auth/session.service.ts src/modules/auth/session.service.spec.ts
git commit -m "feat(api): add SessionService (UA parsing + session lifecycle)"
```

---

## Task 8: JwtAccessStrategy + global JwtAccessGuard

**Files:**
- Create: `api/src/modules/auth/strategies/jwt-access.strategy.ts`
- Create: `api/src/modules/auth/guards/jwt-access.guard.ts`

**Interfaces:**
- Consumes: `ConfigService`, `SessionService` (`isActive`), `Reflector`, `IS_PUBLIC_KEY`, `AccessTokenPayload`.
- Produces:
  - `JwtAccessStrategy` (passport name `"jwt-access"`) whose `validate(payload)` throws `UnauthorizedException("SESSION_TERMINATED")` when the session row is inactive, else returns the payload (becomes `req.user`).
  - `JwtAccessGuard extends AuthGuard("jwt-access")` that short-circuits on `@Public()` routes.

- [ ] **Step 1: Write the strategy**

`api/src/modules/auth/strategies/jwt-access.strategy.ts`:
```ts
import { Injectable, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import { AccessTokenPayload } from "../auth.types";
import { SessionService } from "../session.service";

@Injectable()
export class JwtAccessStrategy extends PassportStrategy(Strategy, "jwt-access") {
  constructor(
    config: ConfigService,
    private readonly sessions: SessionService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>("JWT_ACCESS_SECRET"),
    });
  }

  async validate(payload: AccessTokenPayload): Promise<AccessTokenPayload> {
    const session = await this.sessions.isActive(payload.sid);
    if (!session) {
      // Exact string the frontend SessionTerminatedOverlay matches on.
      throw new UnauthorizedException("SESSION_TERMINATED");
    }
    return payload;
  }
}
```

- [ ] **Step 2: Write the guard**

`api/src/modules/auth/guards/jwt-access.guard.ts`:
```ts
import { ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { AuthGuard } from "@nestjs/passport";
import { IS_PUBLIC_KEY } from "../../../common/decorators/public.decorator";

@Injectable()
export class JwtAccessGuard extends AuthGuard("jwt-access") {
  constructor(private readonly reflector: Reflector) {
    super();
  }

  canActivate(context: ExecutionContext): ReturnType<AuthGuard["prototype"]["canActivate"]> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) {
      return true;
    }
    return super.canActivate(context);
  }
}
```

> Note: if the `ReturnType<...>` annotation causes a type error in your TypeScript version, use `boolean | Promise<boolean> | import("rxjs").Observable<boolean>` as the return type instead.

- [ ] **Step 3: Verify build**

Run: `npm run build`
Expected: build succeeds. (These providers are wired into `AuthModule` in Task 10; behavior is proven by the e2e suite in Task 11.)

- [ ] **Step 4: Commit**

```bash
git add src/modules/auth/strategies src/modules/auth/guards
git commit -m "feat(api): add JWT access strategy and session-checking guard"
```

---

## Task 9: DTOs + AuthService

**Files:**
- Create: `api/src/modules/auth/dto/login.dto.ts`
- Create: `api/src/modules/auth/dto/confirm-override.dto.ts`
- Create: `api/src/modules/auth/auth.service.ts`
- Test: `api/src/modules/auth/auth.service.spec.ts`

**Interfaces:**
- Consumes: `PrismaService`, `CryptoService`, `TokenService`, `SessionService`, `ConfigService`, Express `Request`/`Response`.
- Produces: `AuthService`:
  - `login(dto: LoginDto, req: Request, res: Response): Promise<AuthSession>` — throws `UnauthorizedException` (401), `HttpException(423)`, or `ConflictException` (409 `ACTIVE_SESSION_EXISTS`).
  - `confirmOverride(dto: ConfirmOverrideDto, req: Request, res: Response): Promise<AuthSession>`
  - `refresh(req: Request, res: Response): Promise<AuthSession>`
  - `logout(user: AccessTokenPayload, res: Response): Promise<void>`
- Cookie name: `refresh_token`, path `/api/auth`.

- [ ] **Step 1: Write the DTOs**

`api/src/modules/auth/dto/login.dto.ts`:
```ts
import { IsEmail, IsString, MinLength } from "class-validator";

export class LoginDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(1)
  password!: string;
}
```

`api/src/modules/auth/dto/confirm-override.dto.ts`:
```ts
import { IsString, MinLength } from "class-validator";

export class ConfirmOverrideDto {
  @IsString()
  @MinLength(1)
  confirmToken!: string;
}
```

- [ ] **Step 2: Write the failing test (409-on-existing-session branch)**

`api/src/modules/auth/auth.service.spec.ts`:
```ts
import { ConflictException, UnauthorizedException } from "@nestjs/common";
import { Request, Response } from "express";
import { AuthService } from "./auth.service";

function makeReq(): Request {
  return { headers: { "user-agent": "jest" }, ip: "127.0.0.1", cookies: {} } as unknown as Request;
}
function makeRes(): Response {
  return { cookie: jest.fn(), clearCookie: jest.fn() } as unknown as Response;
}

const ACTIVE_USER = {
  id: "u1",
  email: "a@b.ro",
  passwordHash: "hash",
  role: "AGENT",
  status: "ACTIVE",
  organization_id: "org1",
  organization: { status: "ACTIVE" },
};

describe("AuthService.login", () => {
  const crypto = { comparePassword: jest.fn() };
  const sessions = { findActiveByUser: jest.fn(), formatDevice: jest.fn(() => "Chrome on Windows · Desktop") };
  const tokens = { signConfirm: jest.fn(async () => "confirm-token") };
  const prisma = { user: { findUnique: jest.fn() } };

  const service = new AuthService(
    prisma as never,
    crypto as never,
    tokens as never,
    sessions as never,
    { getOrThrow: () => "development" } as never,
  );

  beforeEach(() => jest.clearAllMocks());

  it("throws 401 for a wrong password", async () => {
    prisma.user.findUnique.mockResolvedValue(ACTIVE_USER);
    crypto.comparePassword.mockResolvedValue(false);
    await expect(service.login({ email: "a@b.ro", password: "x" }, makeReq(), makeRes())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it("throws 409 ACTIVE_SESSION_EXISTS when a session already exists", async () => {
    prisma.user.findUnique.mockResolvedValue(ACTIVE_USER);
    crypto.comparePassword.mockResolvedValue(true);
    sessions.findActiveByUser.mockResolvedValue({
      browser: "Chrome",
      os: "Windows",
      deviceType: "desktop",
      location: "Bucharest, Romania",
      lastActivityAt: new Date(),
      loginAt: new Date(),
    });
    await expect(
      service.login({ email: "a@b.ro", password: "x" }, makeReq(), makeRes()),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npm test -- auth.service`
Expected: FAIL — cannot find module `./auth.service`.

- [ ] **Step 4: Write the implementation**

`api/src/modules/auth/auth.service.ts`:
```ts
import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { randomUUID } from "crypto";
import { Request, Response } from "express";
import { PrismaService } from "../../prisma/prisma.service";
import { CryptoService } from "../../common/services/crypto.service";
import { AuthSession } from "./auth.types";
import { ConfirmOverrideDto } from "./dto/confirm-override.dto";
import { LoginDto } from "./dto/login.dto";
import { SessionService } from "./session.service";
import { TokenService } from "./token.service";

const REFRESH_COOKIE = "refresh_token";
const REFRESH_PATH = "/api/auth";

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: CryptoService,
    private readonly tokens: TokenService,
    private readonly sessions: SessionService,
    private readonly config: ConfigService,
  ) {}

  async login(dto: LoginDto, req: Request, res: Response): Promise<AuthSession> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: { organization: { select: { status: true } } },
    });
    if (!user) {
      throw new UnauthorizedException("Invalid credentials");
    }
    if (user.status === "INACTIVE" || user.status === "REMOVED" || user.organization?.status === "SUSPENDED") {
      throw new HttpException(
        { statusCode: 423, code: "LOCKED", message: "Account is locked or suspended." },
        HttpStatus.LOCKED,
      );
    }
    if (!(await this.crypto.comparePassword(dto.password, user.passwordHash))) {
      throw new UnauthorizedException("Invalid credentials");
    }

    const existing = await this.sessions.findActiveByUser(user.id);
    if (existing) {
      const confirmToken = await this.tokens.signConfirm(user.id);
      throw new ConflictException({
        code: "ACTIVE_SESSION_EXISTS",
        confirmToken,
        existingSession: {
          device: this.sessions.formatDevice(existing),
          location: existing.location,
          lastActivity: existing.lastActivityAt.toISOString(),
          loginAt: existing.loginAt.toISOString(),
        },
      });
    }

    return this.issueSession(user.id, user.email, user.role, user.organization_id, req, res, true);
  }

  async confirmOverride(dto: ConfirmOverrideDto, req: Request, res: Response): Promise<AuthSession> {
    let sub: string;
    try {
      ({ sub } = await this.tokens.verifyConfirm(dto.confirmToken));
    } catch {
      throw new UnauthorizedException("Invalid or expired confirm token");
    }
    const user = await this.prisma.user.findUnique({ where: { id: sub } });
    if (!user) {
      throw new UnauthorizedException("Invalid or expired confirm token");
    }
    return this.prisma.$transaction(async (tx) => {
      await this.sessions.deactivateAllForUser(tx, user.id);
      await tx.refreshToken.updateMany({
        where: { user_id: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return this.issueSession(user.id, user.email, user.role, user.organization_id, req, res, false, tx);
    });
  }

  async refresh(req: Request, res: Response): Promise<AuthSession> {
    const raw = this.readRefreshCookie(req);
    if (!raw) {
      throw new UnauthorizedException("Missing refresh token");
    }
    let payload: Awaited<ReturnType<TokenService["verifyRefresh"]>>;
    try {
      payload = await this.tokens.verifyRefresh(raw);
    } catch {
      throw new UnauthorizedException("Invalid refresh token");
    }
    const row = await this.prisma.refreshToken.findUnique({ where: { id: payload.jti } });
    if (!row || !(await this.crypto.compareToken(raw, row.tokenHash))) {
      throw new UnauthorizedException("Invalid refresh token");
    }
    // Reuse of an already-revoked token ⇒ theft: revoke the whole chain.
    if (row.revokedAt) {
      await this.prisma.$transaction([
        this.prisma.refreshToken.updateMany({
          where: { user_id: row.user_id, revokedAt: null },
          data: { revokedAt: new Date() },
        }),
        this.prisma.userSession.updateMany({
          where: { user_id: row.user_id, isActive: true },
          data: { isActive: false, terminatedAt: new Date() },
        }),
      ]);
      throw new UnauthorizedException("Refresh token reuse detected");
    }
    if (row.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException("Expired refresh token");
    }

    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user) {
      throw new UnauthorizedException("Invalid refresh token");
    }

    return this.prisma.$transaction(async (tx) => {
      const jti = randomUUID();
      const refresh = await this.tokens.signRefresh({ sub: user.id, sid: payload.sid, jti });
      const tokenHash = await this.crypto.hashToken(refresh.token);
      await tx.refreshToken.create({
        data: { id: jti, user_id: user.id, tokenHash, expiresAt: refresh.expiresAt },
      });
      await tx.refreshToken.update({
        where: { id: row.id },
        data: { revokedAt: new Date(), replacedById: jti },
      });
      this.setRefreshCookie(res, refresh.token, refresh.expiresAt);
      return this.tokens.signAccess({
        sub: user.id,
        email: user.email,
        role: user.role,
        organization_id: user.organization_id,
        sid: payload.sid,
      });
    });
  }

  async logout(user: { sub: string; sid: string }, res: Response): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.userSession.updateMany({
        where: { id: user.sid, isActive: true },
        data: { isActive: false, terminatedAt: new Date() },
      }),
      this.prisma.refreshToken.updateMany({
        where: { user_id: user.sub, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    this.clearRefreshCookie(res);
  }

  private async issueSession(
    userId: string,
    email: string,
    role: import("@prisma/client").Role,
    organizationId: string | null,
    req: Request,
    res: Response,
    withOwnTx: boolean,
    existingTx?: import("@prisma/client").Prisma.TransactionClient,
  ): Promise<AuthSession> {
    const run = async (tx: import("@prisma/client").Prisma.TransactionClient): Promise<AuthSession> => {
      const session = await this.sessions.create(tx, { userId, organizationId, req });
      const jti = randomUUID();
      const refresh = await this.tokens.signRefresh({ sub: userId, sid: session.id, jti });
      const tokenHash = await this.crypto.hashToken(refresh.token);
      await tx.refreshToken.create({
        data: { id: jti, user_id: userId, tokenHash, expiresAt: refresh.expiresAt },
      });
      await tx.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
      this.setRefreshCookie(res, refresh.token, refresh.expiresAt);
      return this.tokens.signAccess({ sub: userId, email, role, organization_id: organizationId, sid: session.id });
    };
    if (existingTx) {
      return run(existingTx);
    }
    if (withOwnTx) {
      return this.prisma.$transaction(run);
    }
    return run(this.prisma);
  }

  private readRefreshCookie(req: Request): string | undefined {
    const cookies = (req as Request & { cookies?: Record<string, string> }).cookies;
    return cookies?.[REFRESH_COOKIE];
  }

  private setRefreshCookie(res: Response, token: string, expiresAt: Date): void {
    res.cookie(REFRESH_COOKIE, token, {
      httpOnly: true,
      secure: this.config.getOrThrow<string>("NODE_ENV") === "production",
      sameSite: "lax",
      path: REFRESH_PATH,
      expires: expiresAt,
    });
  }

  private clearRefreshCookie(res: Response): void {
    res.clearCookie(REFRESH_COOKIE, { path: REFRESH_PATH });
  }
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npm test -- auth.service`
Expected: PASS (2 tests).

- [ ] **Step 6: Commit**

```bash
git add src/modules/auth/dto src/modules/auth/auth.service.ts src/modules/auth/auth.service.spec.ts
git commit -m "feat(api): add AuthService (login, override, refresh rotation, logout)"
```

---

## Task 10: AuthController + AuthModule + main.ts wiring

**Files:**
- Create: `api/src/modules/auth/auth.controller.ts`
- Create: `api/src/modules/auth/auth.module.ts`
- Modify: `api/src/main.ts` (register `cookie-parser`)
- Modify: `api/src/app.module.ts` (import `AuthModule`, register global `JwtAccessGuard`)

**Interfaces:**
- Consumes: `AuthService`, `TokenService`, `SessionService`, `CryptoService`, `JwtAccessStrategy`, DTOs, `@Public()`, `@CurrentUser()`.
- Produces: routes `POST /api/auth/login`, `/confirm-session-override`, `/refresh`, `/logout`; a global `JwtAccessGuard`.

- [ ] **Step 1: Write the controller**

`api/src/modules/auth/auth.controller.ts`:
```ts
import { Body, Controller, HttpCode, Post, Req, Res } from "@nestjs/common";
import { Request, Response } from "express";
import { Public } from "../../common/decorators/public.decorator";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { AccessTokenPayload, AuthSession } from "./auth.types";
import { AuthService } from "./auth.service";
import { ConfirmOverrideDto } from "./dto/confirm-override.dto";
import { LoginDto } from "./dto/login.dto";

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post("login")
  @HttpCode(200)
  login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    return this.auth.login(dto, req, res);
  }

  @Public()
  @Post("confirm-session-override")
  @HttpCode(200)
  confirmOverride(
    @Body() dto: ConfirmOverrideDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthSession> {
    return this.auth.confirmOverride(dto, req, res);
  }

  @Public()
  @Post("refresh")
  @HttpCode(200)
  refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<AuthSession> {
    return this.auth.refresh(req, res);
  }

  @Post("logout")
  @HttpCode(204)
  async logout(
    @CurrentUser() user: AccessTokenPayload,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logout(user, res);
  }
}
```

- [ ] **Step 2: Write the module**

`api/src/modules/auth/auth.module.ts`:
```ts
import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { CryptoService } from "../../common/services/crypto.service";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { JwtAccessStrategy } from "./strategies/jwt-access.strategy";
import { SessionService } from "./session.service";
import { TokenService } from "./token.service";

@Module({
  imports: [PassportModule, JwtModule.register({})],
  controllers: [AuthController],
  providers: [AuthService, TokenService, SessionService, CryptoService, JwtAccessStrategy],
  exports: [SessionService],
})
export class AuthModule {}
```

- [ ] **Step 3: Register cookie-parser in main.ts**

In `api/src/main.ts`, after `const app = await NestFactory.create(AppModule);` add:
```ts
import cookieParser from "cookie-parser";
```
```ts
app.use(cookieParser());
```
(If your TS config rejects the default import, use `import * as cookieParser from "cookie-parser";`.)

- [ ] **Step 4: Wire AuthModule + global guard in AppModule**

In `api/src/app.module.ts`:
```ts
import { APP_GUARD } from "@nestjs/core";
import { AuthModule } from "./modules/auth/auth.module";
import { JwtAccessGuard } from "./modules/auth/guards/jwt-access.guard";
```
Add `AuthModule` to `imports`, and add to `providers`:
```ts
{ provide: APP_GUARD, useClass: JwtAccessGuard },
```

- [ ] **Step 5: Verify build + boot**

Run: `npm run build`
Expected: build succeeds.

Run: `npm run start:dev` (leave it running for the next check), then in another shell:
Run: `curl -i -s -X POST http://localhost:3000/api/auth/login -H 'Content-Type: application/json' -d '{"email":"agent@demo.ro","password":"Password123!"}'`
Expected: `HTTP/1.1 200`, a JSON body `{"token":"...","expiresAt":"..."}`, and a `Set-Cookie: refresh_token=...; Path=/api/auth; HttpOnly` header. Then stop `start:dev`.

- [ ] **Step 6: Commit**

```bash
git add src/modules/auth/auth.controller.ts src/modules/auth/auth.module.ts src/main.ts src/app.module.ts
git commit -m "feat(api): wire auth controller, module, cookie-parser, and global guard"
```

---

## Task 11: End-to-end auth flow tests

**Files:**
- Create: `api/test/auth.e2e-spec.ts`

**Interfaces:**
- Consumes: the full app via `AppModule`, `PrismaService`, Supertest. Creates its own isolated fixture user (email `e2e@demo.ro`) so it never collides with seeded single-session users; cleans it up afterward.

**Prerequisite:** DB is up (`docker compose up -d`) and migrated. This suite does not require the seed.

- [ ] **Step 1: Write the e2e suite**

`api/test/auth.e2e-spec.ts`:
```ts
import { INestApplication, ValidationPipe } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { Test } from "@nestjs/testing";
import * as cookieParser from "cookie-parser";
import * as request from "supertest";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma/prisma.service";
import { CryptoService } from "../src/common/services/crypto.service";

const EMAIL = "e2e@demo.ro";
const PASSWORD = "Password123!";

describe("Auth (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let userId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api");
    app.use(cookieParser());
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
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
        firstName: "E2E",
        lastName: "User",
        avatarInitials: "EU",
        role: "AGENT",
        status: "ACTIVE",
        organization_id: null,
      },
    });
    userId = user.id;
  });

  afterAll(async () => {
    await prisma.userSession.deleteMany({ where: { user_id: userId } });
    await prisma.refreshToken.deleteMany({ where: { user_id: userId } });
    await prisma.user.delete({ where: { id: userId } });
    await app.close();
  });

  beforeEach(async () => {
    await prisma.userSession.deleteMany({ where: { user_id: userId } });
    await prisma.refreshToken.deleteMany({ where: { user_id: userId } });
  });

  const cookieOf = (res: request.Response): string => {
    const setCookie = res.headers["set-cookie"] as unknown as string[] | undefined;
    return setCookie?.[0]?.split(";")[0] ?? "";
  };

  it("logs in with valid credentials", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: EMAIL, password: PASSWORD });
    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe("string");
    expect(typeof res.body.expiresAt).toBe("string");
    expect(cookieOf(res)).toContain("refresh_token=");
  });

  it("rejects a wrong password with 401", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: EMAIL, password: "wrong" });
    expect(res.status).toBe(401);
  });

  it("returns 409 ACTIVE_SESSION_EXISTS on a second login, and override takes over", async () => {
    const first = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: EMAIL, password: PASSWORD });
    const firstAccess = first.body.token as string;

    const conflict = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: EMAIL, password: PASSWORD });
    expect(conflict.status).toBe(409);
    expect(conflict.body.code).toBe("ACTIVE_SESSION_EXISTS");
    expect(typeof conflict.body.confirmToken).toBe("string");
    expect(conflict.body.existingSession.device).toContain("·");

    const override = await request(app.getHttpServer())
      .post("/api/auth/confirm-session-override")
      .send({ confirmToken: conflict.body.confirmToken });
    expect(override.status).toBe(200);

    // The first session is now terminated: its access token is rejected verbatim.
    const blocked = await request(app.getHttpServer())
      .post("/api/auth/logout")
      .set("Authorization", `Bearer ${firstAccess}`);
    expect(blocked.status).toBe(401);
    expect(blocked.body).toEqual({ message: "SESSION_TERMINATED" });
  });

  it("rotates the refresh cookie and rejects reuse of the old one", async () => {
    const login = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: EMAIL, password: PASSWORD });
    const oldCookie = cookieOf(login);

    const refreshed = await request(app.getHttpServer())
      .post("/api/auth/refresh")
      .set("Cookie", oldCookie);
    expect(refreshed.status).toBe(200);
    expect(typeof refreshed.body.token).toBe("string");

    const reuse = await request(app.getHttpServer())
      .post("/api/auth/refresh")
      .set("Cookie", oldCookie);
    expect(reuse.status).toBe(401);
  });

  it("logs out and blocks the terminated session", async () => {
    const login = await request(app.getHttpServer())
      .post("/api/auth/login")
      .send({ email: EMAIL, password: PASSWORD });
    const access = login.body.token as string;

    const logout = await request(app.getHttpServer())
      .post("/api/auth/logout")
      .set("Authorization", `Bearer ${access}`);
    expect(logout.status).toBe(204);

    const after = await request(app.getHttpServer())
      .post("/api/auth/logout")
      .set("Authorization", `Bearer ${access}`);
    expect(after.status).toBe(401);
    expect(after.body).toEqual({ message: "SESSION_TERMINATED" });
  });
});
```

- [ ] **Step 2: Ensure the e2e config loads env**

Confirm `api/test/jest-e2e.json` exists (it ships with the Nest scaffold). If it does not set up env loading, ensure `.env` is present in `api/` — `ConfigModule.forRoot({ isGlobal: true })` reads it at `app.init()`. No code change needed if `.env` exists.

- [ ] **Step 3: Run the e2e suite**

Run: `npm run test:e2e -- auth`
Expected: PASS (5 tests). If Jest reports open handles, that is the DB pool closing after `app.close()` and is harmless; add `--forceExit` if needed.

- [ ] **Step 4: Commit**

```bash
git add test/auth.e2e-spec.ts
git commit -m "test(api): add end-to-end auth flow coverage"
```

---

## Self-Review Notes

- **Spec coverage:** Docker DB (T1), Prisma + models + migration (T2), seed (T3), CryptoService (T4), TokenService + payload shape (T5), error envelope + `@Public`/`@CurrentUser` (T6), SessionService (T7), guard/strategy + `SESSION_TERMINATED` (T8), AuthService flows incl. 409/refresh rotation/reuse-revocation/logout (T9), controller/module/cookie-parser/global guard (T10), e2e proof of every flow (T11). Deferred items (password reset, Socket.io emit, CASL, audit/tenant) are explicitly out of scope per the approved spec.
- **httpOnly cookie decision** is honored: `AuthSession` body stays `{ token, expiresAt }`; refresh token only ever travels in the `refresh_token` cookie (path `/api/auth`).
- **bcrypt-lookup pitfall resolved:** refresh tokens carry a self-generated `jti` used as the `RefreshToken.id`, so the row is found by id and then `bcrypt.compare`d — never looked up by recomputed hash.
- **Type consistency:** `AuthSession`, `AccessTokenPayload`, `RefreshTokenPayload`, `signAccess/signRefresh/verifyRefresh/signConfirm/verifyConfirm`, `findActiveByUser/formatDevice/isActive/create/deactivateAllForUser`, and the `refresh_token` cookie name are used identically across tasks.
- **Known environment caveat:** `test:e2e` requires the Docker DB running and migrated; the suite provisions and tears down its own `e2e@demo.ro` fixture and cleans sessions between tests to respect the single-session rule.
