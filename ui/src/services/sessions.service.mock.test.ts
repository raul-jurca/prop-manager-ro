import { beforeEach, describe, expect, it, vi } from "vitest";

// Force the mock (demo) code paths and skip the artificial latency.
vi.mock("@/lib/use-mocks", () => ({ USE_MOCKS: true }));
vi.mock("@/lib/delay", () => ({ delay: () => Promise.resolve() }));

const { resetMockSessions, sessionsService } = await import("@/services/sessions.service");

describe("sessionsService (mock)", () => {
  beforeEach(() => {
    resetMockSessions();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("returns the seeded sessions on the first read", async () => {
    const random = vi.spyOn(Math, "random");
    const list = await sessionsService.getAll();
    expect(list.length).toBeGreaterThan(10);
    expect(random).not.toHaveBeenCalled();
  });

  it("does not advance within the 30 s tick", async () => {
    const first = await sessionsService.getAll();
    const random = vi.spyOn(Math, "random");
    const again = await sessionsService.getAll();
    expect(again).toEqual(first);
    expect(random).not.toHaveBeenCalled();
  });

  it("advances one tick per 30 s elapsed", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-29T12:00:00.000Z"));
    const first = await sessionsService.getAll();
    vi.setSystemTime(new Date("2026-11-29T12:00:31.000Z"));
    // 1 bump on index 0, no drop, a new (non-suspicious) session.
    const values = [0, 0, 0.99, 0.1, 0.9, 0, 0.5, 0.5];
    let i = 0;
    vi.spyOn(Math, "random").mockImplementation(() => values[Math.min(i++, values.length - 1)]);
    const second = await sessionsService.getAll();
    expect(second).toHaveLength(first.length + 1);
    expect(second[0].lastActivityAt).toBe("2026-11-29T12:00:31.000Z");
  });

  it("keeps terminated sessions out of later ticks", async () => {
    const [target] = await sessionsService.getAll();
    await sessionsService.terminate(target.sessionId);
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const after = await sessionsService.getAll();
    expect(after.some((s) => s.sessionId === target.sessionId)).toBe(false);
  });

  it("terminateAll removes every session of the user", async () => {
    const list = await sessionsService.getAll();
    const userId = list[0].userId;
    await sessionsService.terminateAll(userId);
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const after = await sessionsService.getAll();
    expect(after.some((s) => s.userId === userId)).toBe(false);
  });
});
