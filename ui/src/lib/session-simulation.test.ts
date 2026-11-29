import { describe, expect, it } from "vitest";
import {
  MAX_TICKS_PER_READ,
  simulateSessionTick,
  simulateSessionTicks,
  type Rng,
} from "@/lib/session-simulation";
import type { UserSession } from "@/types/session.types";

const NOW = new Date("2026-11-29T12:00:00.000Z");
const EARLIER = "2026-11-29T10:00:00.000Z";

function session(i: number, extra: Partial<UserSession> = {}): UserSession {
  return {
    sessionId: `s${i}`,
    userId: `u${i}`,
    userEmail: `u${i}@demo.ro`,
    userName: `User ${i}`,
    userRole: "AGENT",
    organizationId: "org-1",
    organizationName: "Org",
    deviceType: "desktop",
    browser: "Firefox",
    os: "Linux",
    ipAddress: "1.1.1.1",
    location: "Cluj, RO",
    loginAt: EARLIER,
    lastActivityAt: EARLIER,
    isCurrentSession: false,
    isSuspicious: false,
    ...extra,
  };
}

const sessions = (n: number) => Array.from({ length: n }, (_, i) => session(i));

/** Replays the given values, then repeats the last one. */
function scripted(values: number[]): Rng {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}

/** Mulberry32 — a small deterministic generator. */
function seeded(seed: number): Rng {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("simulateSessionTick", () => {
  it("returns an empty list unchanged", () => {
    expect(simulateSessionTick([], seeded(1), NOW)).toEqual([]);
  });

  it("does not mutate the input", () => {
    const input = sessions(12);
    const copy = structuredClone(input);
    simulateSessionTick(input, seeded(7), NOW);
    expect(input).toEqual(copy);
  });

  it("bumps the activity of 1–3 sessions and nothing else when no event fires", () => {
    // 1 bump (0.0 → 1), on index 0; drop roll 0.99, new-session roll 0.99.
    const out = simulateSessionTick(sessions(3), scripted([0, 0, 0.99, 0.99]), NOW);
    expect(out).toHaveLength(3);
    expect(out[0].lastActivityAt).toBe(NOW.toISOString());
    expect(out[1].lastActivityAt).toBe(EARLIER);
  });

  it("drops a session only when there are more than 10", () => {
    const drop = [0, 0, 0.05, 0.5, 0.99];
    expect(simulateSessionTick(sessions(10), scripted(drop), NOW)).toHaveLength(10);
    expect(simulateSessionTick(sessions(11), scripted(drop), NOW)).toHaveLength(10);
  });

  it("never drops the current session", () => {
    const input = sessions(11);
    input[5] = { ...input[5], isCurrentSession: true };
    const out = simulateSessionTick(input, scripted([0, 0, 0.05, 0.5, 0.99]), NOW);
    expect(out).toHaveLength(11);
    expect(out.some((s) => s.isCurrentSession)).toBe(true);
  });

  it("adds a suspicious session for an existing user", () => {
    // no drop; new session; suspicious; seed user index 1 of 2.
    const out = simulateSessionTick(sessions(2), scripted([0, 0, 0.99, 0.1, 0.1, 0.6]), NOW);
    expect(out).toHaveLength(3);
    const added = out[2];
    expect(added.userId).toBe("u1");
    expect(added.isSuspicious).toBe(true);
    expect(added.suspiciousReason).toBeTruthy();
    expect(added.isCurrentSession).toBe(false);
    expect(added.loginAt).toBe(NOW.toISOString());
    expect(out.slice(0, 2).map((s) => s.sessionId)).not.toContain(added.sessionId);
  });

  it("adds a normal session at the seed user's location", () => {
    const out = simulateSessionTick(sessions(2), scripted([0, 0, 0.99, 0.1, 0.9, 0]), NOW);
    expect(out).toHaveLength(3);
    expect(out[2].isSuspicious).toBe(false);
    expect(out[2].suspiciousReason).toBeUndefined();
    expect(out[2].location).toBe("Cluj, RO");
  });

  it("is deterministic for a seeded rng", () => {
    const a = simulateSessionTick(sessions(14), seeded(42), NOW);
    const b = simulateSessionTick(sessions(14), seeded(42), NOW);
    expect(a).toEqual(b);
  });

  it("keeps session ids unique over many ticks", () => {
    const rng = seeded(3);
    let list = sessions(14);
    for (let i = 0; i < 200; i++) {
      list = simulateSessionTick(list, rng, new Date(NOW.getTime() + i * 30_000));
    }
    expect(new Set(list.map((s) => s.sessionId)).size).toBe(list.length);
    expect(list.length).toBeGreaterThan(0);
  });
});

describe("simulateSessionTicks", () => {
  it("returns a copy for zero ticks", () => {
    const input = sessions(3);
    const out = simulateSessionTicks(input, 0, seeded(1), NOW);
    expect(out).toEqual(input);
    expect(out).not.toBe(input);
  });

  it("runs at most MAX_TICKS_PER_READ ticks", () => {
    let calls = 0;
    const rng: Rng = () => {
      calls++;
      return 0.99; // 3 bumps, no drop, no new session: 1 + 3 + 1 + 1 calls per tick
    };
    simulateSessionTicks(sessions(3), 50, rng, NOW);
    expect(calls).toBe(MAX_TICKS_PER_READ * 6);
  });
});
