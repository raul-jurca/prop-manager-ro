import type { TFunction } from "i18next";
import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api-client";
import {
  filterAdminUsers,
  sortUsersInvitedFirst,
  userMutationErrorMessage,
  visibleAdminUsers,
} from "@/lib/user-list";
import type { User } from "@/types/user.types";

const user = (id: string, patch: Partial<User> = {}): User => ({
  id,
  name: `User ${id}`,
  email: `${id}@example.ro`,
  role: "AGENT",
  organization_id: "org-1",
  avatar_initials: "U",
  status: "ACTIVE",
  ...patch,
});

const ALL = { search: "", orgId: "ALL", role: "ALL", status: "ALL" };

// Echoes the key and its options, so the assertions see what was translated.
const t = ((key: string, opts?: Record<string, unknown>) =>
  opts ? `${key} ${JSON.stringify(opts)}` : key) as unknown as TFunction;

describe("sortUsersInvitedFirst", () => {
  it("puts invitations first and keeps the rest in order", () => {
    const list = [
      user("a"),
      user("b", { status: "INVITED" }),
      user("c"),
      user("d", { status: "INVITED" }),
    ];
    expect(sortUsersInvitedFirst(list).map((u) => u.id)).toEqual(["b", "d", "a", "c"]);
    expect(list.map((u) => u.id)).toEqual(["a", "b", "c", "d"]);
  });
});

describe("visibleAdminUsers", () => {
  it("hides REMOVED users", () => {
    const list = [user("a"), user("b", { status: "REMOVED" }), user("c", { status: "INVITED" })];
    expect(visibleAdminUsers(list).map((u) => u.id)).toEqual(["a", "c"]);
  });
});

describe("filterAdminUsers", () => {
  const list = [
    user("a", { name: "Ana Pop", organization_id: "org-1" }),
    user("b", { role: "OWNER", organization_id: "org-2", status: "INACTIVE" }),
    user("c", { email: "mihai@vila.ro", status: undefined }),
  ];

  it("returns everyone with no filter", () => {
    expect(filterAdminUsers(list, ALL)).toHaveLength(3);
  });

  it("filters by organization, role and status (missing status = ACTIVE)", () => {
    expect(filterAdminUsers(list, { ...ALL, orgId: "org-2" }).map((u) => u.id)).toEqual(["b"]);
    expect(filterAdminUsers(list, { ...ALL, role: "OWNER" }).map((u) => u.id)).toEqual(["b"]);
    expect(filterAdminUsers(list, { ...ALL, status: "ACTIVE" }).map((u) => u.id)).toEqual([
      "a",
      "c",
    ]);
  });

  it("searches name and email, case-insensitively", () => {
    expect(filterAdminUsers(list, { ...ALL, search: " ana " }).map((u) => u.id)).toEqual(["a"]);
    expect(filterAdminUsers(list, { ...ALL, search: "VILA.RO" }).map((u) => u.id)).toEqual(["c"]);
  });
});

describe("userMutationErrorMessage", () => {
  it("translates USER_LIMIT_REACHED with the limit", () => {
    const err = new ApiError(403, "limit", {
      code: "USER_LIMIT_REACHED",
      body: { maxUsers: 300, currentCount: 300 },
    });
    expect(userMutationErrorMessage(err, t)).toBe('errors.userLimitReached {"max":300}');
  });

  it("falls back to the API message, then errors.tryAgain", () => {
    expect(userMutationErrorMessage(new ApiError(409, "Already removed"), t)).toBe(
      "Already removed",
    );
    expect(userMutationErrorMessage(new Error("boom"), t)).toBe("errors.tryAgain");
  });
});
