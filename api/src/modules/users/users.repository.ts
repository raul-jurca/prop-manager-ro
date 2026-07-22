import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, Role, User } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";

export interface CreateUserWithLimitInput {
  organizationId: string;
  email: string;
  firstName: string;
  lastName: string;
  avatarInitials: string;
  role: Role;
  passwordHash: string;
  resetTokenHash: string;
  resetExpiresAt: Date;
}

export interface OrganizationCounts {
  maxUsers: number;
  currentUserCount: number;
}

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
   * Reproduces api/CLAUDE.md §6 verbatim: read maxUsers/currentUserCount inside a
   * transaction, throw 403 USER_LIMIT_REACHED at/over the limit, else create the
   * user + its initial PasswordResetToken and increment currentUserCount.
   */
  createWithLimitCheck(
    input: CreateUserWithLimitInput,
  ): Promise<{ user: User; organization: OrganizationCounts & { name: string } }> {
    return this.prisma.$transaction(async (tx) => {
      const org = await tx.organization.findUnique({
        where: { id: input.organizationId },
        select: { name: true, maxUsers: true, currentUserCount: true },
      });
      if (!org) {
        throw new NotFoundException({ code: "NOT_FOUND", message: "Organization not found." });
      }
      if (org.currentUserCount >= org.maxUsers) {
        throw new ForbiddenException({
          statusCode: 403,
          code: "USER_LIMIT_REACHED",
          message: "Organization has reached its user limit.",
          maxUsers: org.maxUsers,
          currentCount: org.currentUserCount,
        });
      }

      const user = await tx.user.create({
        data: {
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
        data: {
          user_id: user.id,
          tokenHash: input.resetTokenHash,
          expiresAt: input.resetExpiresAt,
        },
      });

      const organization = await tx.organization.update({
        where: { id: input.organizationId },
        data: { currentUserCount: { increment: 1 } },
        select: { name: true, maxUsers: true, currentUserCount: true },
      });

      return { user, organization };
    });
  }
}
