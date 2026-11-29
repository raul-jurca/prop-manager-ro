import { BadRequestException, createParamDecorator, ExecutionContext } from "@nestjs/common";
import { getTenantStore } from "../../prisma/tenant-context";

export const OrganizationId = createParamDecorator(
  (_data: unknown, _ctx: ExecutionContext): string => {
    const store = getTenantStore();
    if (!store || store.organizationId === null) {
      throw new BadRequestException({
        code: "VALIDATION_ERROR",
        message: "organizationId is required (System Admin must pass ?organizationId=).",
      });
    }
    return store.organizationId;
  },
);
