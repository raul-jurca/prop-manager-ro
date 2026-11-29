import type { UserSession } from "@/types/session.types";

/** Random source in `[0, 1)` — `Math.random` in the app, a seeded generator in tests. */
export type Rng = () => number;

/** One simulated step per this many ms (matches the `/system/sessions` poll). */
export const SIMULATION_TICK_MS = 30_000;
/** At most this many steps are replayed at once (e.g. after a long hidden tab). */
export const MAX_TICKS_PER_READ = 5;

/** Below this many sessions the tick never drops one (the demo list stays populated). */
export const MIN_SESSIONS_FOR_DROP = 10;
export const DROP_CHANCE = 0.1;
export const NEW_SESSION_CHANCE = 0.2;
export const SUSPICIOUS_CHANCE = 0.35;

const pick = <T>(list: readonly T[], rng: Rng): T => list[Math.floor(rng() * list.length)];

/**
 * One 30 s "real-time" step of the demo sessions (mock `sessionsService.getAll`):
 * 1–3 sessions get fresh activity, sometimes one (never the current one) ends,
 * and sometimes a user opens a new session — about a third of those are
 * suspicious. Pure: returns a new list and never mutates `list`.
 */
export function simulateSessionTick(
  list: readonly UserSession[],
  rng: Rng,
  now: Date = new Date(),
): UserSession[] {
  if (list.length === 0) return [];
  const next = [...list];
  const nowIso = now.toISOString();

  const bumps = Math.floor(rng() * 3) + 1;
  for (let i = 0; i < bumps; i++) {
    const idx = Math.floor(rng() * next.length);
    next[idx] = { ...next[idx], lastActivityAt: nowIso };
  }

  if (rng() < DROP_CHANCE && next.length > MIN_SESSIONS_FOR_DROP) {
    const idx = Math.floor(rng() * next.length);
    if (!next[idx].isCurrentSession) next.splice(idx, 1);
  }

  if (rng() < NEW_SESSION_CHANCE) {
    const suspicious = rng() < SUSPICIOUS_CHANCE;
    const seed = pick(next, rng);
    next.push({
      ...seed,
      sessionId: `sess_live_${now.getTime()}_${Math.floor(rng() * 1_000_000)}`,
      browser: "Chrome 124",
      os: "Windows 11",
      ipAddress: `92.${Math.floor(rng() * 200)}.xx.xx`,
      location: suspicious ? "Iași, RO" : seed.location,
      loginAt: nowIso,
      lastActivityAt: nowIso,
      isCurrentSession: false,
      isSuspicious: suspicious,
      suspiciousReason: suspicious ? "Login from new location (Iași)" : undefined,
    });
  }

  return next;
}

/** `ticks` steps of {@link simulateSessionTick} (capped at {@link MAX_TICKS_PER_READ}). */
export function simulateSessionTicks(
  list: readonly UserSession[],
  ticks: number,
  rng: Rng,
  now: Date = new Date(),
): UserSession[] {
  let next = [...list];
  for (let i = 0; i < Math.min(ticks, MAX_TICKS_PER_READ); i++) {
    next = simulateSessionTick(next, rng, now);
  }
  return next;
}
