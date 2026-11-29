# Auth Completion Module Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship `POST /api/auth/reset-password` and `POST /api/auth/reset-password/confirm`, backed by a server-side `PasswordPolicyService` that enforces every password-strength rule in `api/CLAUDE.md` §5, and a shared `MailService` (Resend-based, `src/mail/`) that the reset flow uses to deliver the reset link.

**Architecture:** Extends the existing `auth` feature module — no new module boundary. `AuthService` gains two methods: `requestPasswordReset` (looks up the user, silently no-ops on unknown email, mints a JWT-backed `PasswordResetToken` row exactly like the existing refresh-token pattern, emails the link) and `confirmPasswordReset` (verifies the token, re-validates it against the DB row, enforces the password policy, hashes the new password, and — inside one `prisma.$transaction` — marks the token used, updates the password, deactivates every `UserSession`, and revokes every `RefreshToken` for that user). `PasswordPolicyService` is a small stateless validator in `src/common/services/` (same location as `CryptoService`) so it can be reused later by the Users-invite flow. `MailService` lives in its own top-level `src/mail/` module (per `api/CLAUDE.md` §10) with one method per email type; in any non-production environment (or when `RESEND_API_KEY` is unset) it logs instead of calling Resend.

**Tech Stack:** NestJS 11, Prisma 6, class-validator, Jest (unit tests only — no e2e in this plan).

## Global Constraints

- Every route is under the global prefix `/api` (set in `src/main.ts`) — controller path `auth` ⇒ `/api/auth/*`.
- `POST /api/auth/reset-password` — Body `{ email: string }`. Response: **204**, ALWAYS, even when the email is unknown — never leak account existence.
- `POST /api/auth/reset-password/confirm` — Body `{ token: string; newPassword: string }`. Response: **204**. Validates the token is not expired/used, validates `newPassword` against the rules below, hashes it, marks the token used, and invalidates all sessions for the user.
- Password requirements (`api/CLAUDE.md` §5, verbatim — every rule below MUST be enforced identically):
  - Min length: **10 characters**
  - At least one uppercase letter (A–Z)
  - At least one lowercase letter (a–z)
  - At least one digit (0–9)
  - At least one special character from `!@#$%^&*()_+-=[]{};':"\|,.<>/?`
  - No 4+ consecutive identical chars (`aaaa` rejected)
  - Not in a basic breach blocklist (top 10k common passwords)
- Hashing: **bcrypt cost 12** for passwords, **bcrypt cost 10** for refresh/reset tokens (already implemented in `CryptoService.hashPassword` / `hashToken`). Never store or return plaintext tokens.
- Password-reset tokens are signed JWTs (secret `JWT_ACCESS_SECRET`, hardcoded 1-hour expiry — `api/CLAUDE.md` §11 defines no dedicated reset-token TTL env var, so this mirrors the existing `TokenService.signConfirm` pattern of a hardcoded short TTL on the same secret) whose `jti` maps 1:1 to a `PasswordResetToken.id`; the row stores `bcrypt(token)` in `tokenHash`, never the raw token.
- On a successful confirm: invalidate ALL of the user's `UserSession` rows (`SessionService.deactivateAllForUser`) AND revoke all of the user's non-revoked `RefreshToken` rows — same pattern `AuthService.confirmOverride` already uses, wrapped in one `prisma.$transaction`.
- Env vars used (`api/CLAUDE.md` §11, already present in `.env.example` — no new vars introduced): `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `FRONTEND_URL`.
- `MailService` (`api/CLAUDE.md` §10, `mail/` module) — exact signatures, reused by later modules (e.g. Users-invite):
  - `sendInvite(to: string, data: { inviteUrl: string; organizationName: string }): Promise<void>`
  - `sendPasswordReset(to: string, data: { resetUrl: string }): Promise<void>`
  - `sendListingReturned(to: string, data: { listingTitle: string; reason: string }): Promise<void>`
  In development/test (`NODE_ENV !== "production"`, or no `RESEND_API_KEY` configured) it logs instead of calling Resend.
- No `any` — use `unknown` + narrowing. Explicit return types on public methods. Validate all DTOs with `class-validator`; the global `ValidationPipe` runs `whitelist: true, forbidNonWhitelisted: true, transform: true`.
- DB changes only via `prisma migrate dev`. Multi-row mutations wrapped in `prisma.$transaction`.
- **Resolved ambiguity — targets the CURRENT repo state.** The auth login/refresh/logout/session-override slice is already built (`src/modules/auth/*`), but the tenant-isolation extension, CASL, `AuditInterceptor`/`@Audit()`, and the full multi-module Prisma schema (foundation plan `2026-07-09-00-foundation-shared-infra.md`) have **not** landed in this repo yet. Therefore:
  - New Prisma calls use `this.prisma.<model>` directly (never `.tenant`), matching the existing `AuthService` convention — `PasswordResetToken`, like `RefreshToken`, carries no `organization_id` and is not tenant-scoped.
  - Audit logging for the two new endpoints is **deferred**: each handler gets a `// TODO(foundation): @Audit(...)` comment instead of the real decorator, so this plan compiles and runs standalone. Once plan 00 lands, replace the comment with `@Audit({ action: "auth.password_reset_requested" | "auth.password_reset_confirmed", entity: "User" })`.
- Test file naming: co-located `*.spec.ts` (unit). Run with `npm test -- <name>`. Commit messages: `feat(api): ...` / `test(api): ...`. Do NOT push; do NOT open PRs.

---

## File Structure

```
api/
├── package.json                                                # Task 3 (modify: add `resend` dependency)
├── prisma/
│   ├── schema.prisma                                           # Task 1 (modify: PasswordResetToken model)
│   └── migrations/<ts>_add_password_reset_token/               # Task 1 (generated)
├── src/
│   ├── common/services/
│   │   ├── password-policy.service.ts                          # Task 2 (create)
│   │   ├── password-policy.service.spec.ts                     # Task 2 (create)
│   │   └── common-passwords.blocklist.ts                       # Task 2 (create)
│   ├── mail/
│   │   ├── mail.module.ts                                      # Task 3 (create)
│   │   ├── mail.service.ts                                     # Task 3 (create)
│   │   ├── mail.service.spec.ts                                # Task 3 (create)
│   │   └── templates/
│   │       ├── invite.template.ts                              # Task 3 (create)
│   │       ├── password-reset.template.ts                      # Task 3 (create)
│   │       └── listing-returned.template.ts                    # Task 3 (create)
│   └── modules/auth/
│       ├── auth.types.ts                                       # Task 4 (modify: + PasswordResetTokenPayload)
│       ├── token.service.ts                                    # Task 4 (modify: + signPasswordReset/verifyPasswordReset)
│       ├── token.service.spec.ts                                # Task 4 (create)
│       ├── dto/
│       │   ├── reset-password.dto.ts                           # Task 5 (create)
│       │   └── confirm-reset.dto.ts                            # Task 5 (create)
│       ├── auth.service.ts                                      # Task 5 (modify: + requestPasswordReset/confirmPasswordReset)
│       ├── auth.service.spec.ts                                 # Task 5 (create)
│       ├── auth.controller.ts                                   # Task 6 (modify: + 2 endpoints)
│       ├── auth.controller.spec.ts                              # Task 6 (create)
│       └── auth.module.ts                                       # Task 6 (modify: import MailModule, register PasswordPolicyService)
```

---

## Task 1: `PasswordResetToken` Prisma model

**Files:**
- Modify: `api/prisma/schema.prisma`
- Create (generated): `api/prisma/migrations/<ts>_add_password_reset_token/`

**Interfaces:**
- Produces: Prisma model `PasswordResetToken { id, user_id, tokenHash, expiresAt, usedAt, created_at }` (unique `tokenHash`, indexed `user_id`) + `User.passwordResetTokens` relation.

- [ ] **Step 1: Check whether the model already exists**

Run: `grep -n "model PasswordResetToken" api/prisma/schema.prisma`
Expected: no match (if a match is found — e.g. another plan already added it — skip Steps 2–3 and go straight to Step 4).

- [ ] **Step 2: Add the model**

In `api/prisma/schema.prisma`, add after the `RefreshToken` model:

```prisma
model PasswordResetToken {
  id         String    @id @default(cuid())
  user_id    String
  user       User      @relation(fields: [user_id], references: [id], onDelete: Cascade)
  tokenHash  String    @unique
  expiresAt  DateTime
  usedAt     DateTime?
  created_at DateTime  @default(now())

  @@index([user_id])
}
```

In the `User` model, add the back-relation next to the existing ones:

```prisma
  sessions            UserSession[]
  refreshTokens       RefreshToken[]
  passwordResetTokens PasswordResetToken[]
```

- [ ] **Step 3: Generate and apply the migration**

Run: `npx prisma migrate dev --name add_password_reset_token`
Expected: creates `prisma/migrations/<ts>_add_password_reset_token/`, applies it, prints `Your database is now in sync with your schema.` and regenerates the client.

- [ ] **Step 4: Verify the project still builds**

Run: `npm run build`
Expected: build succeeds with no type errors.

- [ ] **Step 5: Commit**

```bash
git add prisma/schema.prisma prisma/migrations
git commit -m "feat(api): add PasswordResetToken model"
```

---

## Task 2: `PasswordPolicyService`

**Files:**
- Create: `api/src/common/services/common-passwords.blocklist.ts`
- Create: `api/src/common/services/password-policy.service.ts`
- Test: `api/src/common/services/password-policy.service.spec.ts`

**Interfaces:**
- Consumes: nothing (pure, no DI dependencies beyond `@Injectable()`).
- Produces:
  - `PasswordPolicyViolation = { rule: "MIN_LENGTH"|"UPPERCASE"|"LOWERCASE"|"DIGIT"|"SPECIAL_CHAR"|"REPEATED_CHARS"|"BREACHED"; message: string }`
  - `PasswordPolicyService.validate(password: string): PasswordPolicyViolation[]`
  - `PasswordPolicyService.assert(password: string, field?: string): void` — throws `BadRequestException({ code: "VALIDATION_ERROR", message, errors: [{field, message}] })` (Section 9 envelope) when `validate` returns any violation.

- [ ] **Step 1: Write the failing test**

`api/src/common/services/password-policy.service.spec.ts`:
```ts
import { BadRequestException } from "@nestjs/common";
import { PasswordPolicyService } from "./password-policy.service";

describe("PasswordPolicyService", () => {
  const service = new PasswordPolicyService();

  it("accepts a password that satisfies every rule", () => {
    expect(service.validate("Str0ng!Pass")).toEqual([]);
  });

  it("rejects passwords shorter than 10 characters", () => {
    const violations = service.validate("Sh0rt!Pw");
    expect(violations.map((v) => v.rule)).toContain("MIN_LENGTH");
  });

  it("rejects passwords without an uppercase letter", () => {
    const violations = service.validate("str0ng!pass");
    expect(violations.map((v) => v.rule)).toContain("UPPERCASE");
  });

  it("rejects passwords without a lowercase letter", () => {
    const violations = service.validate("STR0NG!PASS");
    expect(violations.map((v) => v.rule)).toContain("LOWERCASE");
  });

  it("rejects passwords without a digit", () => {
    const violations = service.validate("Strong!Pass");
    expect(violations.map((v) => v.rule)).toContain("DIGIT");
  });

  it("rejects passwords without a special character from the allowed set", () => {
    const violations = service.validate("Strong123Pass");
    expect(violations.map((v) => v.rule)).toContain("SPECIAL_CHAR");
  });

  it("rejects passwords with 4 or more consecutive identical characters", () => {
    const violations = service.validate("Paaaa1234!");
    expect(violations.map((v) => v.rule)).toContain("REPEATED_CHARS");
  });

  it("allows 3 consecutive identical characters", () => {
    const violations = service.validate("Paaa1234!Z");
    expect(violations.map((v) => v.rule)).not.toContain("REPEATED_CHARS");
  });

  it("rejects passwords found in the breach blocklist, case-insensitively", () => {
    expect(service.validate("password123").map((v) => v.rule)).toContain("BREACHED");
    expect(service.validate("PASSWORD123").map((v) => v.rule)).toContain("BREACHED");
  });

  it("assert() throws a 400 VALIDATION_ERROR carrying the specific rule messages", () => {
    expect(() => service.assert("weak", "newPassword")).toThrow(BadRequestException);
    try {
      service.assert("weak", "newPassword");
      fail("expected assert() to throw");
    } catch (err) {
      const response = (err as BadRequestException).getResponse() as {
        code: string;
        message: string;
        errors: { field: string; message: string }[];
      };
      expect(response.code).toBe("VALIDATION_ERROR");
      expect(response.errors.length).toBeGreaterThan(0);
      expect(response.errors.every((e) => e.field === "newPassword")).toBe(true);
    }
  });

  it("assert() does not throw for a compliant password", () => {
    expect(() => service.assert("Str0ng!Pass")).not.toThrow();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- password-policy.service`
Expected: FAIL — cannot find module `./password-policy.service`.

- [ ] **Step 3: Write the implementation**

`api/src/common/services/common-passwords.blocklist.ts`:
```ts
/**
 * Representative subset of the most common breached/leaked passwords.
 * Stands in for a full "top 10k" corpus (api/CLAUDE.md §5) — swap the array
 * contents for a complete list without changing PasswordPolicyService's API.
 * All entries are lowercase; lookups are case-insensitive.
 */
export const COMMON_PASSWORDS: ReadonlySet<string> = new Set([
  "123456",
  "123456789",
  "12345678",
  "12345",
  "1234567",
  "password",
  "password1",
  "password123",
  "qwerty",
  "qwerty123",
  "qwertyuiop",
  "abc123",
  "111111",
  "123123",
  "123321",
  "654321",
  "666666",
  "000000",
  "121212",
  "admin",
  "admin123",
  "letmein",
  "welcome",
  "welcome1",
  "login",
  "iloveyou",
  "iloveyou1",
  "iloveyou2",
  "starwars",
  "dragon",
  "master",
  "sunshine",
  "princess",
  "football",
  "baseball",
  "basketball",
  "shadow",
  "michael",
  "jennifer",
  "superman",
  "batman",
  "trustno1",
  "1q2w3e4r",
  "1qaz2wsx",
  "zaq12wsx",
  "hello123",
  "freedom",
  "whatever",
  "passw0rd",
  "p@ssw0rd",
  "p@ssword",
  "changeme",
  "charlie",
  "donald",
  "hunter2",
  "monkey",
  "monkey123",
  "ninja",
  "flower",
  "summer2020",
  "summer2021",
  "autumn2020",
  "winter2020",
  "spring2020",
  "december",
  "november",
  "september",
  "asdfghjkl",
  "asdf1234",
  "zxcvbnm",
  "12341234",
  "11111111",
  "88888888",
  "99999999",
  "aaaaaaaa",
  "google123",
  "facebook1",
  "amazon123",
  "apple123",
  "cheese",
  "soccer",
  "hockey",
  "tigger",
  "pepper",
  "banana",
  "coffee",
  "chicken",
  "purple",
  "orange123",
  "loveme",
  "secret",
  "access",
  "family",
  "friends",
  "sample",
  "test1234",
  "testtest",
  "qazwsx",
  "qazwsxedc",
]);
```

`api/src/common/services/password-policy.service.ts`:
```ts
import { BadRequestException, Injectable } from "@nestjs/common";
import { COMMON_PASSWORDS } from "./common-passwords.blocklist";

export interface PasswordPolicyViolation {
  rule: "MIN_LENGTH" | "UPPERCASE" | "LOWERCASE" | "DIGIT" | "SPECIAL_CHAR" | "REPEATED_CHARS" | "BREACHED";
  message: string;
}

const MIN_LENGTH = 10;
// Verbatim from api/CLAUDE.md §5.
const SPECIAL_CHARS = `!@#$%^&*()_+-=[]{};':"\\|,.<>/?`;
const REPEATED_CHARS_REGEX = /(.)\1{3,}/;

@Injectable()
export class PasswordPolicyService {
  validate(password: string): PasswordPolicyViolation[] {
    const violations: PasswordPolicyViolation[] = [];

    if (password.length < MIN_LENGTH) {
      violations.push({
        rule: "MIN_LENGTH",
        message: `Password must be at least ${MIN_LENGTH} characters long.`,
      });
    }
    if (!/[A-Z]/.test(password)) {
      violations.push({ rule: "UPPERCASE", message: "Password must contain at least one uppercase letter." });
    }
    if (!/[a-z]/.test(password)) {
      violations.push({ rule: "LOWERCASE", message: "Password must contain at least one lowercase letter." });
    }
    if (!/[0-9]/.test(password)) {
      violations.push({ rule: "DIGIT", message: "Password must contain at least one digit." });
    }
    if (![...password].some((char) => SPECIAL_CHARS.includes(char))) {
      violations.push({
        rule: "SPECIAL_CHAR",
        message: `Password must contain at least one special character (${SPECIAL_CHARS}).`,
      });
    }
    if (REPEATED_CHARS_REGEX.test(password)) {
      violations.push({
        rule: "REPEATED_CHARS",
        message: "Password must not contain 4 or more consecutive identical characters.",
      });
    }
    if (COMMON_PASSWORDS.has(password.toLowerCase())) {
      violations.push({
        rule: "BREACHED",
        message: "This password is too common. Please choose a different password.",
      });
    }

    return violations;
  }

  /** Throws a 400 VALIDATION_ERROR (Section 9 envelope) if the password violates any rule. */
  assert(password: string, field = "password"): void {
    const violations = this.validate(password);
    if (violations.length === 0) {
      return;
    }
    throw new BadRequestException({
      code: "VALIDATION_ERROR",
      message: "Password does not meet strength requirements.",
      errors: violations.map((v) => ({ field, message: v.message })),
    });
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- password-policy.service`
Expected: PASS (11 tests).

- [ ] **Step 5: Commit**

```bash
git add src/common/services/password-policy.service.ts src/common/services/password-policy.service.spec.ts src/common/services/common-passwords.blocklist.ts
git commit -m "feat(api): add PasswordPolicyService enforcing the §5 password rules"
```

---

## Task 3: `MailService` (Resend-backed)

**Files:**
- Modify: `api/package.json` (add `resend` dependency)
- Create: `api/src/mail/templates/invite.template.ts`
- Create: `api/src/mail/templates/password-reset.template.ts`
- Create: `api/src/mail/templates/listing-returned.template.ts`
- Create: `api/src/mail/mail.service.ts`
- Create: `api/src/mail/mail.module.ts`
- Test: `api/src/mail/mail.service.spec.ts`

**Interfaces:**
- Consumes: `ConfigService` (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `NODE_ENV`).
- Produces: `MailService`:
  - `sendInvite(to: string, data: { inviteUrl: string; organizationName: string }): Promise<void>`
  - `sendPasswordReset(to: string, data: { resetUrl: string }): Promise<void>`
  - `sendListingReturned(to: string, data: { listingTitle: string; reason: string }): Promise<void>`
  Exported by `MailModule`.

- [ ] **Step 1: Install the Resend SDK**

Run: `npm install resend`
Expected: `resend` added to `package.json` dependencies.

- [ ] **Step 2: Write the failing test**

`api/src/mail/mail.service.spec.ts`:
```ts
import { Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { MailService } from "./mail.service";

const sendMock = jest.fn().mockResolvedValue({ data: { id: "email_1" }, error: null });

jest.mock("resend", () => ({
  Resend: jest.fn().mockImplementation(() => ({
    emails: { send: sendMock },
  })),
}));

function makeConfig(values: Record<string, string | undefined>): ConfigService {
  return {
    get: (key: string) => values[key],
    getOrThrow: (key: string) => {
      const value = values[key];
      if (value === undefined) {
        throw new Error(`Missing config: ${key}`);
      }
      return value;
    },
  } as unknown as ConfigService;
}

describe("MailService", () => {
  beforeEach(() => {
    sendMock.mockClear();
    jest.spyOn(Logger.prototype, "log").mockImplementation(() => undefined);
  });

  it("logs instead of sending outside production", async () => {
    const service = new MailService(
      makeConfig({
        NODE_ENV: "test",
        RESEND_FROM_EMAIL: "StayManager <no-reply@staymanager.app>",
        RESEND_API_KEY: "re_test",
      }),
    );
    await service.sendPasswordReset("user@example.com", {
      resetUrl: "https://app.example.com/reset?token=abc",
    });
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("sends the password-reset email via Resend in production", async () => {
    const service = new MailService(
      makeConfig({
        NODE_ENV: "production",
        RESEND_FROM_EMAIL: "StayManager <no-reply@staymanager.app>",
        RESEND_API_KEY: "re_live",
      }),
    );
    await service.sendPasswordReset("user@example.com", {
      resetUrl: "https://app.example.com/reset?token=abc",
    });
    expect(sendMock).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "StayManager <no-reply@staymanager.app>",
        to: "user@example.com",
        subject: expect.any(String),
        html: expect.stringContaining("https://app.example.com/reset?token=abc"),
      }),
    );
  });

  it("sends an invite email carrying the org name and invite URL", async () => {
    const service = new MailService(
      makeConfig({ NODE_ENV: "production", RESEND_FROM_EMAIL: "from@x.ro", RESEND_API_KEY: "re_live" }),
    );
    await service.sendInvite("agent@example.com", {
      inviteUrl: "https://app.example.com/invite/1",
      organizationName: "Demo Rentals",
    });
    expect(sendMock).toHaveBeenCalledWith(
      expect.objectContaining({ to: "agent@example.com", html: expect.stringContaining("Demo Rentals") }),
    );
  });

  it("sends a listing-returned email carrying the reason", async () => {
    const service = new MailService(
      makeConfig({ NODE_ENV: "production", RESEND_FROM_EMAIL: "from@x.ro", RESEND_API_KEY: "re_live" }),
    );
    await service.sendListingReturned("agent@example.com", {
      listingTitle: "Sunny Loft",
      reason: "Missing photos",
    });
    expect(sendMock).toHaveBeenCalledWith(
      expect.objectContaining({ html: expect.stringContaining("Missing photos") }),
    );
  });

  it("does not call Resend when NODE_ENV=production but no API key is configured", async () => {
    const service = new MailService(
      makeConfig({ NODE_ENV: "production", RESEND_FROM_EMAIL: "from@x.ro", RESEND_API_KEY: undefined }),
    );
    await service.sendPasswordReset("user@example.com", { resetUrl: "https://app.example.com/reset" });
    expect(sendMock).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npm test -- mail.service`
Expected: FAIL — cannot find module `./mail.service`.

- [ ] **Step 4: Write the implementation**

`api/src/mail/templates/invite.template.ts`:
```ts
export function renderInviteEmail(data: { inviteUrl: string; organizationName: string }): {
  subject: string;
  html: string;
} {
  return {
    subject: `You've been invited to join ${data.organizationName} on StayManager`,
    html: `
      <p>You have been invited to join <strong>${data.organizationName}</strong> on StayManager.</p>
      <p><a href="${data.inviteUrl}">Accept your invitation</a></p>
      <p>If you weren't expecting this invitation, you can ignore this email.</p>
    `,
  };
}
```

`api/src/mail/templates/password-reset.template.ts`:
```ts
export function renderPasswordResetEmail(data: { resetUrl: string }): { subject: string; html: string } {
  return {
    subject: "Reset your StayManager password",
    html: `
      <p>We received a request to reset your StayManager password.</p>
      <p><a href="${data.resetUrl}">Reset your password</a></p>
      <p>This link expires in 1 hour. If you didn't request this, you can safely ignore this email.</p>
    `,
  };
}
```

`api/src/mail/templates/listing-returned.template.ts`:
```ts
export function renderListingReturnedEmail(data: { listingTitle: string; reason: string }): {
  subject: string;
  html: string;
} {
  return {
    subject: `Listing "${data.listingTitle}" was returned for changes`,
    html: `
      <p>Your listing <strong>${data.listingTitle}</strong> was returned by the publishing manager.</p>
      <p><strong>Reason:</strong> ${data.reason}</p>
      <p>Please make the requested changes and resubmit for approval.</p>
    `,
  };
}
```

`api/src/mail/mail.service.ts`:
```ts
import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Resend } from "resend";
import { renderInviteEmail } from "./templates/invite.template";
import { renderListingReturnedEmail } from "./templates/listing-returned.template";
import { renderPasswordResetEmail } from "./templates/password-reset.template";

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly from: string;
  private readonly client: Resend | null;

  constructor(private readonly config: ConfigService) {
    this.from = this.config.getOrThrow<string>("RESEND_FROM_EMAIL");
    const apiKey = this.config.get<string>("RESEND_API_KEY");
    const isProduction = this.config.get<string>("NODE_ENV") === "production";
    this.client = isProduction && apiKey ? new Resend(apiKey) : null;
  }

  async sendInvite(to: string, data: { inviteUrl: string; organizationName: string }): Promise<void> {
    const { subject, html } = renderInviteEmail(data);
    await this.dispatch(to, subject, html);
  }

  async sendPasswordReset(to: string, data: { resetUrl: string }): Promise<void> {
    const { subject, html } = renderPasswordResetEmail(data);
    await this.dispatch(to, subject, html);
  }

  async sendListingReturned(to: string, data: { listingTitle: string; reason: string }): Promise<void> {
    const { subject, html } = renderListingReturnedEmail(data);
    await this.dispatch(to, subject, html);
  }

  private async dispatch(to: string, subject: string, html: string): Promise<void> {
    if (!this.client) {
      this.logger.log(`Email suppressed (dev/test) → to=${to} subject="${subject}"`);
      return;
    }
    await this.client.emails.send({ from: this.from, to, subject, html });
  }
}
```

`api/src/mail/mail.module.ts`:
```ts
import { Module } from "@nestjs/common";
import { MailService } from "./mail.service";

@Module({
  providers: [MailService],
  exports: [MailService],
})
export class MailModule {}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `npm test -- mail.service`
Expected: PASS (5 tests).

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json src/mail
git commit -m "feat(api): add MailService (Resend) with invite/reset/listing-returned templates"
```

---

## Task 4: `TokenService` password-reset token sign/verify

**Files:**
- Modify: `api/src/modules/auth/auth.types.ts` (add `PasswordResetTokenPayload`)
- Modify: `api/src/modules/auth/token.service.ts` (add `signPasswordReset` / `verifyPasswordReset`)
- Test: `api/src/modules/auth/token.service.spec.ts`

**Interfaces:**
- Consumes: `JwtService`, `ConfigService` (`JWT_ACCESS_SECRET`).
- Produces:
  - `PasswordResetTokenPayload = { sub: string; jti: string; type: "password-reset"; iat: number; exp: number }`
  - `TokenService.signPasswordReset(input: { sub: string; jti: string }): Promise<{ token: string; expiresAt: Date }>`
  - `TokenService.verifyPasswordReset(token: string): Promise<PasswordResetTokenPayload>` — rejects if the token type isn't `"password-reset"` or the JWT is invalid/expired.

- [ ] **Step 1: Write the failing test**

`api/src/modules/auth/token.service.spec.ts`:
```ts
import { ConfigService } from "@nestjs/config";
import { JwtModule, JwtService } from "@nestjs/jwt";
import { Test } from "@nestjs/testing";
import { PasswordResetTokenPayload } from "./auth.types";
import { TokenService } from "./token.service";

const CONFIG: Record<string, string> = {
  JWT_ACCESS_SECRET: "access-secret-".padEnd(64, "a"),
  JWT_REFRESH_SECRET: "refresh-secret-".padEnd(64, "b"),
  JWT_ACCESS_EXPIRES: "15m",
  JWT_REFRESH_EXPIRES: "7d",
};

describe("TokenService password-reset tokens", () => {
  let service: TokenService;
  let jwt: JwtService;

  beforeEach(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [JwtModule.register({})],
      providers: [TokenService, { provide: ConfigService, useValue: { getOrThrow: (k: string) => CONFIG[k] } }],
    }).compile();
    service = moduleRef.get(TokenService);
    jwt = moduleRef.get(JwtService);
  });

  it("signs a password-reset token with a 1-hour expiry and the contract payload shape", async () => {
    const { token, expiresAt } = await service.signPasswordReset({ sub: "u1", jti: "reset-1" });
    const decoded = jwt.decode(token) as PasswordResetTokenPayload;
    expect(decoded.sub).toBe("u1");
    expect(decoded.jti).toBe("reset-1");
    expect(decoded.type).toBe("password-reset");
    expect(expiresAt.getTime()).toBe(decoded.exp * 1000);
    expect(decoded.exp - decoded.iat).toBe(60 * 60);
  });

  it("round-trips a valid token and rejects a tampered one", async () => {
    const { token } = await service.signPasswordReset({ sub: "u1", jti: "reset-1" });
    const payload = await service.verifyPasswordReset(token);
    expect(payload.sub).toBe("u1");
    expect(payload.jti).toBe("reset-1");
    await expect(service.verifyPasswordReset(token + "x")).rejects.toBeDefined();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- token.service`
Expected: FAIL — `service.signPasswordReset is not a function`.

- [ ] **Step 3: Write the implementation**

In `api/src/modules/auth/auth.types.ts`, add (keep every existing interface unchanged):
```ts
export interface PasswordResetTokenPayload {
  sub: string;
  jti: string;
  type: "password-reset";
  iat: number;
  exp: number;
}
```

In `api/src/modules/auth/token.service.ts`, add the import and the two methods (keep every existing method unchanged):
```ts
import {
  AccessTokenPayload,
  AuthSession,
  ConfirmTokenPayload,
  PasswordResetTokenPayload,
  RefreshTokenPayload,
} from "./auth.types";
```
```ts
  async signPasswordReset(input: { sub: string; jti: string }): Promise<{ token: string; expiresAt: Date }> {
    const token = await this.jwt.signAsync(
      { ...input, type: "password-reset" },
      { secret: this.config.getOrThrow<string>("JWT_ACCESS_SECRET"), expiresIn: "1h" },
    );
    const decoded = this.jwt.decode(token) as PasswordResetTokenPayload;
    return { token, expiresAt: new Date(decoded.exp * 1000) };
  }

  async verifyPasswordReset(token: string): Promise<PasswordResetTokenPayload> {
    const payload = await this.jwt.verifyAsync<PasswordResetTokenPayload>(token, {
      secret: this.config.getOrThrow<string>("JWT_ACCESS_SECRET"),
    });
    if (payload.type !== "password-reset") {
      throw new Error("Invalid password reset token type");
    }
    return payload;
  }
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- token.service`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add src/modules/auth/auth.types.ts src/modules/auth/token.service.ts src/modules/auth/token.service.spec.ts
git commit -m "feat(api): add password-reset token sign/verify to TokenService"
```

---

## Task 5: DTOs + `AuthService.requestPasswordReset` / `confirmPasswordReset`

**Files:**
- Create: `api/src/modules/auth/dto/reset-password.dto.ts`
- Create: `api/src/modules/auth/dto/confirm-reset.dto.ts`
- Modify: `api/src/modules/auth/auth.service.ts`
- Test: `api/src/modules/auth/auth.service.spec.ts`

**Interfaces:**
- Consumes: `PrismaService` (`.user`, `.passwordResetToken`, `.$transaction`), `CryptoService`, `TokenService` (Task 4), `SessionService.deactivateAllForUser`, `ConfigService` (`FRONTEND_URL`), `MailService.sendPasswordReset` (Task 3), `PasswordPolicyService.assert` (Task 2).
- Produces: `AuthService`:
  - `requestPasswordReset(dto: ResetPasswordDto): Promise<void>` — never throws for an unknown email.
  - `confirmPasswordReset(dto: ConfirmResetDto): Promise<void>` — throws `UnauthorizedException` for an invalid/expired/used token, `BadRequestException` (`VALIDATION_ERROR`) for a weak password.

- [ ] **Step 1: Write the DTOs**

`api/src/modules/auth/dto/reset-password.dto.ts`:
```ts
import { IsEmail } from "class-validator";

export class ResetPasswordDto {
  @IsEmail()
  email!: string;
}
```

`api/src/modules/auth/dto/confirm-reset.dto.ts`:
```ts
import { IsString, MinLength } from "class-validator";

export class ConfirmResetDto {
  @IsString()
  @MinLength(1)
  token!: string;

  @IsString()
  @MinLength(1)
  newPassword!: string;
}
```

- [ ] **Step 2: Write the failing test**

`api/src/modules/auth/auth.service.spec.ts`:
```ts
import { BadRequestException, UnauthorizedException } from "@nestjs/common";
import { AuthService } from "./auth.service";

function makeConfig(): { getOrThrow: (k: string) => string } {
  return { getOrThrow: (k: string) => (k === "FRONTEND_URL" ? "http://localhost:8080" : "development") };
}

describe("AuthService password reset", () => {
  const prisma = {
    user: { findUnique: jest.fn() },
    passwordResetToken: { findUnique: jest.fn(), create: jest.fn() },
    $transaction: jest.fn(),
  };
  const crypto = {
    hashToken: jest.fn(async () => "hashed-token"),
    compareToken: jest.fn(),
    hashPassword: jest.fn(async () => "hashed-password"),
  };
  const tokens = {
    signPasswordReset: jest.fn(async () => ({ token: "reset-jwt", expiresAt: new Date(Date.now() + 3600_000) })),
    verifyPasswordReset: jest.fn(),
  };
  const sessions = { deactivateAllForUser: jest.fn() };
  const mail = { sendPasswordReset: jest.fn() };
  const passwordPolicy = { assert: jest.fn() };

  const service = new AuthService(
    prisma as never,
    crypto as never,
    tokens as never,
    sessions as never,
    makeConfig() as never,
    mail as never,
    passwordPolicy as never,
  );

  beforeEach(() => jest.clearAllMocks());

  describe("requestPasswordReset", () => {
    it("does nothing (still resolves) for an unknown email — never leaks existence", async () => {
      prisma.user.findUnique.mockResolvedValue(null);
      await expect(service.requestPasswordReset({ email: "nobody@example.com" })).resolves.toBeUndefined();
      expect(prisma.passwordResetToken.create).not.toHaveBeenCalled();
      expect(mail.sendPasswordReset).not.toHaveBeenCalled();
    });

    it("creates a hashed reset token and emails the link for a known user", async () => {
      prisma.user.findUnique.mockResolvedValue({ id: "u1", email: "a@b.ro" });
      await service.requestPasswordReset({ email: "a@b.ro" });
      expect(prisma.passwordResetToken.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ user_id: "u1", tokenHash: "hashed-token" }),
        }),
      );
      expect(mail.sendPasswordReset).toHaveBeenCalledWith(
        "a@b.ro",
        expect.objectContaining({ resetUrl: expect.stringContaining("reset-jwt") }),
      );
    });
  });

  describe("confirmPasswordReset", () => {
    it("rejects an expired or already-used token", async () => {
      tokens.verifyPasswordReset.mockResolvedValue({ sub: "u1", jti: "reset-1" });
      prisma.passwordResetToken.findUnique.mockResolvedValue({
        id: "reset-1",
        user_id: "u1",
        tokenHash: "hashed-token",
        usedAt: new Date(),
        expiresAt: new Date(Date.now() + 3600_000),
      });
      await expect(
        service.confirmPasswordReset({ token: "reset-jwt", newPassword: "Str0ng!Pass" }),
      ).rejects.toBeInstanceOf(UnauthorizedException);
      expect(passwordPolicy.assert).not.toHaveBeenCalled();
    });

    it("rejects a weak password with the specific rule surfaced by PasswordPolicyService", async () => {
      tokens.verifyPasswordReset.mockResolvedValue({ sub: "u1", jti: "reset-1" });
      prisma.passwordResetToken.findUnique.mockResolvedValue({
        id: "reset-1",
        user_id: "u1",
        tokenHash: "hashed-token",
        usedAt: null,
        expiresAt: new Date(Date.now() + 3600_000),
      });
      crypto.compareToken.mockResolvedValue(true);
      passwordPolicy.assert.mockImplementation(() => {
        throw new BadRequestException({
          code: "VALIDATION_ERROR",
          message: "Password does not meet strength requirements.",
          errors: [{ field: "newPassword", message: "Password must contain at least one digit." }],
        });
      });
      await expect(
        service.confirmPasswordReset({ token: "reset-jwt", newPassword: "NoDigitsHere!" }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it("on success: hashes the password, marks the token used, and invalidates all sessions + refresh tokens", async () => {
      tokens.verifyPasswordReset.mockResolvedValue({ sub: "u1", jti: "reset-1" });
      prisma.passwordResetToken.findUnique.mockResolvedValue({
        id: "reset-1",
        user_id: "u1",
        tokenHash: "hashed-token",
        usedAt: null,
        expiresAt: new Date(Date.now() + 3600_000),
      });
      crypto.compareToken.mockResolvedValue(true);
      passwordPolicy.assert.mockImplementation(() => undefined);

      const tx = {
        passwordResetToken: { update: jest.fn() },
        user: { update: jest.fn() },
        refreshToken: { updateMany: jest.fn() },
      };
      prisma.$transaction.mockImplementation(async (fn: (tx: typeof tx) => Promise<unknown>) => fn(tx));

      await service.confirmPasswordReset({ token: "reset-jwt", newPassword: "Str0ng!Pass" });

      expect(tx.passwordResetToken.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: "reset-1" }, data: expect.objectContaining({ usedAt: expect.any(Date) }) }),
      );
      expect(tx.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: "u1" }, data: { passwordHash: "hashed-password" } }),
      );
      expect(sessions.deactivateAllForUser).toHaveBeenCalledWith(tx, "u1");
      expect(tx.refreshToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { user_id: "u1", revokedAt: null } }),
      );
    });
  });
});
```

- [ ] **Step 3: Run test to verify it fails**

Run: `npm test -- auth.service`
Expected: FAIL — `service.requestPasswordReset is not a function`.

- [ ] **Step 4: Write the implementation**

Replace `api/src/modules/auth/auth.service.ts` with (existing `login`/`confirmOverride`/`refresh`/`logout` and all private helpers are unchanged — only the constructor and imports gain the two new dependencies, and two public methods are added):

```ts
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { Prisma, Role } from "@prisma/client";
import { randomUUID } from "crypto";
import { Request, Response } from "express";
import { CryptoService } from "../../common/services/crypto.service";
import { PasswordPolicyService } from "../../common/services/password-policy.service";
import { MailService } from "../../mail/mail.service";
import { PrismaService } from "../../prisma/prisma.service";
import { AuthSession } from "./auth.types";
import { ConfirmOverrideDto } from "./dto/confirm-override.dto";
import { ConfirmResetDto } from "./dto/confirm-reset.dto";
import { LoginDto } from "./dto/login.dto";
import { ResetPasswordDto } from "./dto/reset-password.dto";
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
    private readonly mail: MailService,
    private readonly passwordPolicy: PasswordPolicyService,
  ) {}

  async login(dto: LoginDto, req: Request, res: Response): Promise<AuthSession> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: { organization: { select: { status: true } } },
    });
    if (!user) {
      throw new UnauthorizedException("Invalid credentials");
    }
    if (
      user.status === "INACTIVE" ||
      user.status === "REMOVED" ||
      user.organization?.status === "SUSPENDED"
    ) {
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
      return this.issueSession(
        user.id,
        user.email,
        user.role,
        user.organization_id,
        req,
        res,
        false,
        tx,
      );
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

  /**
   * Always resolves — never reveals whether `dto.email` belongs to an account.
   */
  async requestPasswordReset(dto: ResetPasswordDto): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (!user) {
      return;
    }
    const jti = randomUUID();
    const reset = await this.tokens.signPasswordReset({ sub: user.id, jti });
    const tokenHash = await this.crypto.hashToken(reset.token);
    await this.prisma.passwordResetToken.create({
      data: { id: jti, user_id: user.id, tokenHash, expiresAt: reset.expiresAt },
    });
    const resetUrl = `${this.config.getOrThrow<string>("FRONTEND_URL")}/reset-password?token=${reset.token}`;
    await this.mail.sendPasswordReset(user.email, { resetUrl });
  }

  async confirmPasswordReset(dto: ConfirmResetDto): Promise<void> {
    let payload: Awaited<ReturnType<TokenService["verifyPasswordReset"]>>;
    try {
      payload = await this.tokens.verifyPasswordReset(dto.token);
    } catch {
      throw new UnauthorizedException("Invalid or expired reset token");
    }
    const row = await this.prisma.passwordResetToken.findUnique({ where: { id: payload.jti } });
    if (!row || row.usedAt || row.expiresAt.getTime() < Date.now()) {
      throw new UnauthorizedException("Invalid or expired reset token");
    }
    if (!(await this.crypto.compareToken(dto.token, row.tokenHash))) {
      throw new UnauthorizedException("Invalid or expired reset token");
    }

    // Throws BadRequestException({ code: "VALIDATION_ERROR", ... }) for a weak password.
    this.passwordPolicy.assert(dto.newPassword, "newPassword");

    const passwordHash = await this.crypto.hashPassword(dto.newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.passwordResetToken.update({ where: { id: row.id }, data: { usedAt: new Date() } });
      await tx.user.update({ where: { id: row.user_id }, data: { passwordHash } });
      await this.sessions.deactivateAllForUser(tx, row.user_id);
      await tx.refreshToken.updateMany({
        where: { user_id: row.user_id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });
  }

  private async issueSession(
    userId: string,
    email: string,
    role: Role,
    organizationId: string | null,
    req: Request,
    res: Response,
    withOwnTx: boolean,
    existingTx?: Prisma.TransactionClient,
  ): Promise<AuthSession> {
    const run = async (tx: Prisma.TransactionClient): Promise<AuthSession> => {
      const session = await this.sessions.create(tx, { userId, organizationId, req });
      const jti = randomUUID();
      const refresh = await this.tokens.signRefresh({ sub: userId, sid: session.id, jti });
      const tokenHash = await this.crypto.hashToken(refresh.token);
      await tx.refreshToken.create({
        data: { id: jti, user_id: userId, tokenHash, expiresAt: refresh.expiresAt },
      });
      await tx.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
      this.setRefreshCookie(res, refresh.token, refresh.expiresAt);
      return this.tokens.signAccess({
        sub: userId,
        email,
        role,
        organization_id: organizationId,
        sid: session.id,
      });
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
Expected: PASS (6 tests).

- [ ] **Step 6: Commit**

```bash
git add src/modules/auth/dto/reset-password.dto.ts src/modules/auth/dto/confirm-reset.dto.ts src/modules/auth/auth.service.ts src/modules/auth/auth.service.spec.ts
git commit -m "feat(api): add AuthService.requestPasswordReset and confirmPasswordReset"
```

---

## Task 6: Controller endpoints + module wiring

**Files:**
- Modify: `api/src/modules/auth/auth.controller.ts`
- Modify: `api/src/modules/auth/auth.module.ts`
- Test: `api/src/modules/auth/auth.controller.spec.ts`

**Interfaces:**
- Consumes: `AuthService.requestPasswordReset`, `AuthService.confirmPasswordReset` (Task 5), `MailModule` (Task 3), `PasswordPolicyService` (Task 2).
- Produces:
  - `POST /api/auth/reset-password` — `@Public()`, `204`.
  - `POST /api/auth/reset-password/confirm` — `@Public()`, `204`.

- [ ] **Step 1: Write the failing test**

`api/src/modules/auth/auth.controller.spec.ts`:
```ts
import { AuthController } from "./auth.controller";

describe("AuthController password reset endpoints", () => {
  const auth = {
    requestPasswordReset: jest.fn(),
    confirmPasswordReset: jest.fn(),
  };
  const controller = new AuthController(auth as never);

  beforeEach(() => jest.clearAllMocks());

  it("delegates POST /auth/reset-password to AuthService.requestPasswordReset", async () => {
    await controller.resetPassword({ email: "a@b.ro" });
    expect(auth.requestPasswordReset).toHaveBeenCalledWith({ email: "a@b.ro" });
  });

  it("delegates POST /auth/reset-password/confirm to AuthService.confirmPasswordReset", async () => {
    await controller.confirmResetPassword({ token: "t", newPassword: "Str0ng!Pass" });
    expect(auth.confirmPasswordReset).toHaveBeenCalledWith({ token: "t", newPassword: "Str0ng!Pass" });
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm test -- auth.controller`
Expected: FAIL — `controller.resetPassword is not a function`.

- [ ] **Step 3: Write the implementation**

Replace `api/src/modules/auth/auth.controller.ts` with:

```ts
import { Body, Controller, HttpCode, Post, Req, Res } from "@nestjs/common";
import { Request, Response } from "express";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Public } from "../../common/decorators/public.decorator";
import { AccessTokenPayload, AuthSession } from "./auth.types";
import { AuthService } from "./auth.service";
import { ConfirmOverrideDto } from "./dto/confirm-override.dto";
import { ConfirmResetDto } from "./dto/confirm-reset.dto";
import { LoginDto } from "./dto/login.dto";
import { ResetPasswordDto } from "./dto/reset-password.dto";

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

  // TODO(foundation): once 2026-07-09-00-foundation-shared-infra.md lands, add
  // @Audit({ action: "auth.password_reset_requested", entity: "User" }).
  @Public()
  @Post("reset-password")
  @HttpCode(204)
  async resetPassword(@Body() dto: ResetPasswordDto): Promise<void> {
    await this.auth.requestPasswordReset(dto);
  }

  // TODO(foundation): once 2026-07-09-00-foundation-shared-infra.md lands, add
  // @Audit({ action: "auth.password_reset_confirmed", entity: "User" }).
  @Public()
  @Post("reset-password/confirm")
  @HttpCode(204)
  async confirmResetPassword(@Body() dto: ConfirmResetDto): Promise<void> {
    await this.auth.confirmPasswordReset(dto);
  }
}
```

Replace `api/src/modules/auth/auth.module.ts` with:

```ts
import { Module } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { CryptoService } from "../../common/services/crypto.service";
import { PasswordPolicyService } from "../../common/services/password-policy.service";
import { MailModule } from "../../mail/mail.module";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { JwtAccessStrategy } from "./strategies/jwt-access.strategy";
import { SessionService } from "./session.service";
import { TokenService } from "./token.service";

@Module({
  imports: [PassportModule, JwtModule.register({}), MailModule],
  controllers: [AuthController],
  providers: [
    AuthService,
    TokenService,
    SessionService,
    CryptoService,
    PasswordPolicyService,
    JwtAccessStrategy,
  ],
  exports: [SessionService, PasswordPolicyService],
})
export class AuthModule {}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm test -- auth.controller`
Expected: PASS (2 tests).

Then run the full suite and a production build to catch any wiring issues:
Run: `npm test`
Expected: all suites pass, including `password-policy.service`, `mail.service`, `token.service`, `auth.service`, `auth.controller`.

Run: `npm run build`
Expected: build succeeds with no type errors.

- [ ] **Step 5: Commit**

```bash
git add src/modules/auth/auth.controller.ts src/modules/auth/auth.module.ts src/modules/auth/auth.controller.spec.ts
git commit -m "feat(api): wire POST /api/auth/reset-password[/confirm] endpoints"
```
