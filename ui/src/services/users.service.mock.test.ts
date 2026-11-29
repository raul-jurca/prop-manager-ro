import { describe, expect, it, vi } from "vitest";
import { apiErrorCode, isConflict, userLimitError } from "@/lib/api-errors";

// Force the mock (demo) code paths.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: true }));
// Skip the artificial demo latency.
vi.mock("@/lib/delay", () => ({ delay: () => Promise.resolve() }));

const { usersService } = await import("@/services/users.service");
const { users } = await import("@/data/mockData");
const { findSystemOrgForOrgId, setOrgCurrentUserCount } =
  await import("@/data/mock-system-organizations");

const seats = () => findSystemOrgForOrgId("org-1")?.currentUserCount;
const invite = (email: string) =>
  usersService.invite({ name: "Ana Pop", email, role: "AGENT", organization_id: "org-1" });

describe("usersService (mock mode)", () => {
  it("findSystemOrgForOrgId maps the auth org to its system org", () => {
    expect(findSystemOrgForOrgId("org-1")?.id).toBe("sysorg-1");
    expect(findSystemOrgForOrgId("sysorg-2")?.id).toBe("sysorg-2");
    expect(findSystemOrgForOrgId("nope")).toBeUndefined();
  });

  it("invite creates an INVITED user and takes a seat", async () => {
    setOrgCurrentUserCount("sysorg-1", 287);

    const created = await invite("ana.pop@example.ro");

    expect(created).toMatchObject({ status: "INVITED", avatar_initials: "AP" });
    expect(users[0].id).toBe(created.id);
    expect(seats()).toBe(288);
  });

  it("invite with a known email is a 409 CONFLICT", async () => {
    const err: unknown = await invite("ANA.POP@example.ro").catch((e: unknown) => e);

    expect(isConflict(err)).toBe(true);
    expect(apiErrorCode(err)).toBe("CONFLICT");
  });

  it("invite at the limit throws USER_LIMIT_REACHED and takes no seat", async () => {
    setOrgCurrentUserCount("sysorg-1", 300);

    const err: unknown = await invite("full@example.ro").catch((e: unknown) => e);

    expect(userLimitError(err)).toEqual({ maxUsers: 300, currentCount: 300 });
    expect(users.some((u) => u.email === "full@example.ro")).toBe(false);
    expect(seats()).toBe(300);
  });

  it("deactivate frees a seat; removing the INACTIVE user does not free another", async () => {
    setOrgCurrentUserCount("sysorg-1", 287);
    const { id } = await invite("inactive@example.ro");
    expect(seats()).toBe(288);
    // Like the API, an INVITED user cannot be toggled.
    expect(isConflict(await usersService.deactivate(id).catch((e: unknown) => e))).toBe(true);

    const active = users.find((u) => u.organization_id === "org-1" && u.status === "ACTIVE");
    if (!active) throw new Error("no ACTIVE org-1 user in the mock seed");
    await usersService.deactivate(active.id); // ACTIVE → INACTIVE
    expect(seats()).toBe(287);

    await usersService.remove(active.id);
    expect(users.find((u) => u.id === active.id)?.status).toBe("REMOVED");
    expect(seats()).toBe(287);
    // Removing twice is a 409, as on the API.
    expect(isConflict(await usersService.remove(active.id).catch((e: unknown) => e))).toBe(true);
    // Restore it for the following tests.
    await usersService.restore(active.id);
  });

  it("restore re-takes a seat and is refused at the limit", async () => {
    const target = users.find((u) => u.organization_id === "org-1" && u.status === "ACTIVE");
    if (!target) throw new Error("no ACTIVE org-1 user in the mock seed");

    setOrgCurrentUserCount("sysorg-1", 287);
    await usersService.remove(target.id);
    expect(seats()).toBe(286);

    setOrgCurrentUserCount("sysorg-1", 300);
    const err: unknown = await usersService.restore(target.id).catch((e: unknown) => e);
    expect(userLimitError(err)).not.toBeNull();

    setOrgCurrentUserCount("sysorg-1", 286);
    await expect(usersService.restore(target.id)).resolves.toMatchObject({ status: "ACTIVE" });
    expect(seats()).toBe(287);
  });

  it("revoking an invitation deletes the row and frees its seat", async () => {
    setOrgCurrentUserCount("sysorg-1", 287);
    const { id } = await invite("revoke@example.ro");

    await usersService.remove(id);

    expect(users.some((u) => u.id === id)).toBe(false);
    expect(seats()).toBe(287);
  });

  it("resendInvite only accepts INVITED users", async () => {
    const { id } = await invite("resend@example.ro");
    await expect(usersService.resendInvite(id)).resolves.toEqual({ ok: true });

    const active = users.find((u) => u.status === "ACTIVE");
    const err: unknown = await usersService.resendInvite(active?.id ?? "").catch((e: unknown) => e);
    expect(isConflict(err)).toBe(true);
  });

  it("reactivating at the limit throws USER_LIMIT_REACHED", async () => {
    const active = users.find((u) => u.organization_id === "org-1" && u.status === "ACTIVE");
    if (!active) throw new Error("no ACTIVE org-1 user in the mock seed");
    setOrgCurrentUserCount("sysorg-1", 287);
    await usersService.deactivate(active.id);
    setOrgCurrentUserCount("sysorg-1", 300);

    const err: unknown = await usersService.deactivate(active.id).catch((e: unknown) => e);

    expect(userLimitError(err)).not.toBeNull();
    expect(users.find((u) => u.id === active.id)?.status).toBe("INACTIVE");
    setOrgCurrentUserCount("sysorg-1", 287);
  });

  it("update rejects a blank name", async () => {
    const { id } = await invite("blank@example.ro");
    await expect(usersService.update(id, { name: "  " })).rejects.toMatchObject({ status: 400 });
  });

  it("update splits the name and recomputes initials", async () => {
    const { id } = await invite("edit@example.ro");

    const updated = await usersService.update(id, { name: "  Ioana Maria Pop ", phone: " " });

    expect(updated).toMatchObject({
      name: "Ioana Maria Pop",
      firstName: "Ioana",
      lastName: "Maria Pop",
      avatar_initials: "IM",
      phone: null,
    });
  });

  it("getAll without an org reports system org ids, like the API's sysadmin list", async () => {
    const all = await usersService.getAll();
    const scoped = await usersService.getAll("org-1");

    expect(scoped.length).toBeGreaterThan(0);
    for (const u of scoped) {
      expect(all.find((x) => x.id === u.id)?.organization_id).toBe("sysorg-1");
    }
    // The seed itself is untouched.
    expect(users.find((u) => u.id === scoped[0].id)?.organization_id).toBe("org-1");
  });

  it("a sysadmin invite into a system org lands in that org's /org/users list", async () => {
    setOrgCurrentUserCount("sysorg-1", 287);
    const created = await usersService.invite({
      name: "Sys Invite",
      email: "sys.invite@example.ro",
      role: "AGENT",
      organization_id: "sysorg-1",
    });

    expect(created.organization_id).toBe("org-1");
    expect((await usersService.getAll("org-1")).some((u) => u.id === created.id)).toBe(true);
    expect(seats()).toBe(288);
  });
});
