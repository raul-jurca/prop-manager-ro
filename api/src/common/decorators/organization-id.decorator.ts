import { BadRequestException, createParamDecorator, ExecutionContext } from "@nestjs/common";
import { getTenantStore } from "../../prisma/tenant-context";

/** The tenant org, or 400 when there is none (a sysadmin must pass `?organizationId=`). */
export function requireOrganizationId(organizationId: string | null | undefined): string {
  if (!organizationId) {
    throw new BadRequestException({
      code: "VALIDATION_ERROR",
      message: "organizationId is required (System Admin must pass ?organizationId=).",
    });
  }
  return organizationId;
}

export const OrganizationId = createParamDecorator(
  (_data: unknown, _ctx: ExecutionContext): string =>
    requireOrganizationId(getTenantStore()?.organizationId),
);

/**
 * Like `@OrganizationId()` but never throws: `null` when there is no tenant (a sysadmin without
 * `?organizationId=`). Only for routes that work without an organization for some inputs (the
 * files avatar flow) — the service then calls `requireOrganizationId` for everything else.
 */
export const OptionalOrganizationId = createParamDecorator(
  (_data: unknown, _ctx: ExecutionContext): string | null =>
    getTenantStore()?.organizationId ?? null,
);
