import { MfaMethod, Role, User, UserStatus } from "@prisma/client";
import { buildInitials, splitName, UsersMapper } from "./users.mapper";

function makeUser(overrides: Partial<User> = {}): User {
  const now = new Date("2026-01-01T00:00:00.000Z");
  return {
    id: "user_1",
    email: "maria@agent.ro",
    passwordHash: "$2b$12$shouldneverleak",
    firstName: "Maria",
    lastName: "Ionescu",
    phone: null,
    avatarUrl: null,
    avatarInitials: "MI",
    role: "AGENT" as Role,
    status: "ACTIVE" as UserStatus,
    mfaMethod: "email" as MfaMethod,
    lastLoginAt: null,
    lastActivityAt: null,
    organization_id: "org_1",
    created_at: now,
    updated_at: now,
    ...overrides,
  } as User;
}

describe("UsersMapper.toResponse", () => {
  it("maps every wire field and never leaks passwordHash", () => {
    const dto = UsersMapper.toResponse(makeUser());
    expect(dto).toEqual({
      id: "user_1",
      name: "Maria Ionescu",
      email: "maria@agent.ro",
      role: "AGENT",
      organization_id: "org_1",
      avatar_initials: "MI",
      status: "ACTIVE",
      last_active: undefined,
      firstName: "Maria",
      lastName: "Ionescu",
      phone: null,
      avatarUrl: null,
      mfaMethod: "email",
      createdAt: "2026-01-01T00:00:00.000Z",
      lastLoginAt: null,
    });
    expect(dto).not.toHaveProperty("passwordHash");
  });

  it("maps organization_id null (platform-level user) to an empty string", () => {
    const dto = UsersMapper.toResponse(makeUser({ organization_id: null }));
    expect(dto.organization_id).toBe("");
  });

  it("formats last_active from lastActivityAt when present", () => {
    const dto = UsersMapper.toResponse(
      makeUser({ lastActivityAt: new Date("2026-02-15T10:30:00.000Z") }),
    );
    expect(dto.last_active).toBe("2026-02-15T10:30:00.000Z");
  });
});

describe("splitName", () => {
  it("splits a two-word name", () => {
    expect(splitName("Maria Ionescu")).toEqual({ firstName: "Maria", lastName: "Ionescu" });
  });

  it("keeps trailing words joined into lastName", () => {
    expect(splitName("Ana Maria Popescu")).toEqual({ firstName: "Ana", lastName: "Maria Popescu" });
  });

  it("handles a single-word name", () => {
    expect(splitName("Cher")).toEqual({ firstName: "Cher", lastName: "" });
  });

  it("handles empty input", () => {
    expect(splitName("   ")).toEqual({ firstName: "", lastName: "" });
  });
});

describe("buildInitials", () => {
  it("builds initials from two words", () => {
    expect(buildInitials("Maria Ionescu")).toBe("MI");
  });

  it("caps at two characters for longer names", () => {
    expect(buildInitials("Ana Maria Popescu")).toBe("AM");
  });

  it("falls back to ?? for empty input", () => {
    expect(buildInitials("   ")).toBe("??");
  });
});
