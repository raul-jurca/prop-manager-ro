import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { MfaMethod, Prisma, Role, User, UserStatus } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

/** A stored invite / reset token row: `id` is the JWT `jti` that `confirmPasswordReset` looks up. */
export interface InviteTokenInput {
  id: string;
  tokenHash: string;
  expiresAt: Date;
}

export interface CreateUserWithLimitInput {
  /** Pre-generated so the invite token (signed before the transaction) can carry it as `sub`. */
  userId: string;
  organizationId: string;
  email: string;
  firstName: string;
  lastName: string;
  avatarInitials: string;
  role: Role;
  passwordHash: string;
  inviteToken: InviteTokenInput;
}

export interface OrganizationCounts {
  maxUsers: number;
  currentUserCount: number;
}

export interface UpdateProfileInput {
  firstName?: string;
  lastName?: string;
  avatarInitials?: string;
  phone?: string | null;
  mfaMethod?: MfaMethod;
}

/** Statuses that occupy a seat in `Organization.currentUserCount` (api/CLAUDE.md §6). */
const SEAT_STATUSES: readonly UserStatus[] = ["ACTIVE", "INVITED"];

const COUNTS_SELECT = { maxUsers: true, currentUserCount: true } as const;

type Tx = Prisma.TransactionClient;

/**
 * Takes one seat atomically: increment first (the UPDATE row-locks the organization, so a
 * concurrent seat-taker waits and sees the new value), then reject if that overshot the limit.
 * Throwing rolls the whole transaction back. 403 body = api/CLAUDE.md §6; `currentCount` is
 * the count before this attempt.
 */
async function takeSeat(
  tx: Tx,
  organizationId: string,
): Promise<OrganizationCounts & { name: string }> {
  let org: OrganizationCounts & { name: string };
  try {
    org = await tx.organization.update({
      where: { id: organizationId },
      data: { currentUserCount: { increment: 1 } },
      select: { name: true, ...COUNTS_SELECT },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
      throw new NotFoundException({ code: "NOT_FOUND", message: "Organization not found." });
    }
    throw err;
  }
  if (org.currentUserCount > org.maxUsers) {
    throw new ForbiddenException({
      statusCode: 403,
      code: "USER_LIMIT_REACHED",
      message: "Organization has reached its user limit.",
      maxUsers: org.maxUsers,
      currentCount: org.currentUserCount - 1,
    });
  }
  return org;
}

function freeSeat(tx: Tx, organizationId: string): Promise<OrganizationCounts> {
  return tx.organization.update({
    where: { id: organizationId },
    data: { currentUserCount: { decrement: 1 } },
    select: COUNTS_SELECT,
  });
}

/**
 * Status change guarded by the status the caller saw: 0 rows ⇒ someone changed the user
 * concurrently ⇒ 409, so a seat is never taken or freed twice.
 */
async function setStatusFrom(
  tx: Tx,
  userId: string,
  from: UserStatus,
  to: UserStatus,
): Promise<User> {
  const { count } = await tx.user.updateMany({
    where: { id: userId, status: from },
    data: { status: to },
  });
  if (count === 0) {
    throw new ConflictException({
      code: "CONFLICT",
      message: "The user was changed by another request. Reload and try again.",
    });
  }
  return tx.user.findUniqueOrThrow({ where: { id: userId } });
}

type StatusChangeResult = { user: User; organization: OrganizationCounts | null };

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  findMany(where: Prisma.UserWhereInput): Promise<User[]> {
    return this.prisma.user.findMany({ where, orderBy: { created_at: "desc" } });
  }

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
  }

  /**
   * One transaction: take a seat (403 USER_LIMIT_REACHED at the limit, see `takeSeat`), then
   * create the INVITED user and its invite token.
   */
  createWithLimitCheck(
    input: CreateUserWithLimitInput,
  ): Promise<{ user: User; organization: OrganizationCounts & { name: string } }> {
    return this.prisma.$transaction(async (tx) => {
      const organization = await takeSeat(tx, input.organizationId);

      const user = await tx.user.create({
        data: {
          id: input.userId,
          email: input.email,
          passwordHash: input.passwordHash,
          firstName: input.firstName,
          lastName: input.lastName,
          avatarInitials: input.avatarInitials,
          role: input.role,
          status: "INVITED",
          organization_id: input.organizationId,
        },
      });

      await tx.passwordResetToken.create({
        data: { ...input.inviteToken, user_id: user.id },
      });

      return { user, organization };
    });
  }

  /**
   * ACTIVE <-> INACTIVE only. Reactivating takes a seat (403 USER_LIMIT_REACHED at the
   * limit); deactivating frees one. Skips the organization when organizationId is null.
   */
  toggleStatus(
    userId: string,
    organizationId: string | null,
    goingActive: boolean,
  ): Promise<StatusChangeResult> {
    if (goingActive) {
      return this.activate(userId, organizationId, "INACTIVE");
    }
    return this.prisma.$transaction(async (tx) => {
      const user = await setStatusFrom(tx, userId, "ACTIVE", "INACTIVE");
      const organization = organizationId ? await freeSeat(tx, organizationId) : null;
      return { user, organization };
    });
  }

  /**
   * Soft delete: status -> REMOVED. Frees a seat only when `previousStatus` held one
   * (ACTIVE or INVITED) — an INACTIVE user was already decremented on deactivation. The
   * update is conditional on `previousStatus` (409 if it changed meanwhile). `organization`
   * is null when nothing was decremented.
   */
  remove(
    userId: string,
    organizationId: string | null,
    previousStatus: UserStatus,
  ): Promise<StatusChangeResult> {
    return this.prisma.$transaction(async (tx) => {
      const user = await setStatusFrom(tx, userId, previousStatus, "REMOVED");
      const organization =
        organizationId && SEAT_STATUSES.includes(previousStatus)
          ? await freeSeat(tx, organizationId)
          : null;
      return { user, organization };
    });
  }

  /** REMOVED -> ACTIVE, taking a seat exactly like reactivation. */
  restore(userId: string, organizationId: string | null): Promise<StatusChangeResult> {
    return this.activate(userId, organizationId, "REMOVED");
  }

  updateProfile(id: string, data: UpdateProfileInput): Promise<User> {
    return this.prisma.user.update({ where: { id }, data });
  }

  /**
   * Invalidates the user's unused reset/invite tokens (the newest link wins) and stores
   * the fresh one, atomically.
   */
  async replaceInviteToken(userId: string, token: InviteTokenInput): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.passwordResetToken.deleteMany({ where: { user_id: userId, usedAt: null } }),
      this.prisma.passwordResetToken.create({ data: { ...token, user_id: userId } }),
    ]);
  }

  async findOrganizationName(organizationId: string): Promise<string | null> {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { name: true },
    });
    return org?.name ?? null;
  }

  updateRole(id: string, role: Role): Promise<User> {
    return this.prisma.user.update({ where: { id }, data: { role } });
  }

  /** `from` -> ACTIVE in one transaction, taking a seat first when the user has an org. */
  private activate(
    userId: string,
    organizationId: string | null,
    from: UserStatus,
  ): Promise<StatusChangeResult> {
    return this.prisma.$transaction(async (tx) => {
      const organization = organizationId ? await takeSeat(tx, organizationId) : null;
      const user = await setStatusFrom(tx, userId, from, "ACTIVE");
      return {
        user,
        organization: organization && {
          maxUsers: organization.maxUsers,
          currentUserCount: organization.currentUserCount,
        },
      };
    });
  }
}
