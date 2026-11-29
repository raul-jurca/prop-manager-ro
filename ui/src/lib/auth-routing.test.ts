import { describe, expect, it } from "vitest";
import { decideBootstrap, resolveDashboardPath } from "@/lib/auth-routing";
import type { Role } from "@/lib/roles";

describe("resolveDashboardPath", () => {
  it.each<[Role, string]>([
    ["SYSTEM_ADMINISTRATOR", "/system/dashboard"],
    ["ORG_ADMIN", "/org/details"],
    ["DEVELOPER", "/loguri"],
    ["PUBLISHING_MANAGER", "/"],
    ["AGENT", "/"],
    ["OWNER", "/"],
  ])("%s lands on %s", (role, path) => {
    expect(resolveDashboardPath(role)).toBe(path);
  });
});

describe("decideBootstrap", () => {
  it("fetches /auth/me when a token is stored", () => {
    expect(decideBootstrap({ hasToken: true, signedOut: false })).toBe("fetch-me");
  });

  it("prefers the stored token even if a stale signed-out flag is set", () => {
    expect(decideBootstrap({ hasToken: true, signedOut: true })).toBe("fetch-me");
  });

  it("tries the refresh cookie when there is no token and the user did not sign out", () => {
    expect(decideBootstrap({ hasToken: false, signedOut: false })).toBe("refresh-then-fetch-me");
  });

  it("stays signed out after an explicit sign-out", () => {
    expect(decideBootstrap({ hasToken: false, signedOut: true })).toBe("unauthenticated");
  });
});
