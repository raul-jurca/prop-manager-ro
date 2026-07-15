import { ExecutionContext, ForbiddenException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Role } from "@prisma/client";
import { RolesGuard } from "./roles.guard";

function ctxFor(role: Role): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
  } as unknown as ExecutionContext;
}

describe("RolesGuard", () => {
  it("allows when no @Roles metadata is present", () => {
    const reflector = { getAllAndOverride: () => undefined } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    expect(guard.canActivate(ctxFor("AGENT"))).toBe(true);
  });

  it("allows a matching role", () => {
    const reflector = { getAllAndOverride: () => ["ORG_ADMIN"] } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    expect(guard.canActivate(ctxFor("ORG_ADMIN"))).toBe(true);
  });

  it("always allows SYSTEM_ADMINISTRATOR", () => {
    const reflector = { getAllAndOverride: () => ["ORG_ADMIN"] } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    expect(guard.canActivate(ctxFor("SYSTEM_ADMINISTRATOR"))).toBe(true);
  });

  it("rejects a non-matching role", () => {
    const reflector = { getAllAndOverride: () => ["ORG_ADMIN"] } as unknown as Reflector;
    const guard = new RolesGuard(reflector);
    expect(() => guard.canActivate(ctxFor("AGENT"))).toThrow(ForbiddenException);
  });
});
