import { z } from "zod";
import { TeamSide } from "./schema.js";

/**
 * The dugout display: a screen by the pitch (an iPad, say) that shows the clock, the score and
 * the suspensions as the umpire's watch runs them. The watch sends a snapshot to the API itself
 * whenever something changes (the clock starting or stopping, a goal, a card, a period ending)
 * and every so often besides, and the display polls the API. Between snapshots the display keeps
 * counting by itself from `at`, so it needs a new one only when something changes, not every
 * second, and copes with a watch whose connection drops in and out.
 */

export const LIVE_PHASES = ["ready", "playing", "break", "next_period", "full_time", "shootout", "ended"] as const;

const Ms = z.int().min(0).max(24 * 60 * 60 * 1000);

const LiveTeam = z.strictObject({
  name: z.string().trim().min(1).max(80),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
});

export const LiveSuspension = z.strictObject({
  team: TeamSide,
  player: z.int().min(0).max(999).nullable(),
  color: z.enum(["green", "yellow"]),
  /** Left of the suspension at `at`. Counts down only while the clock runs. */
  remainingMs: Ms,
  totalMs: Ms,
});

export const LiveGoal = z.strictObject({
  team: TeamSide,
  player: z.int().min(0).max(999).nullable(),
  period: z.int().min(1).max(8),
  clockMs: Ms,
});

export const LiveState = z.strictObject({
  /** The match's id, as the watch made it. */
  matchId: z.uuid(),
  /** When the watch took the snapshot (its clock, UTC). */
  at: z.iso.datetime(),
  phase: z.enum(LIVE_PHASES),
  period: z.int().min(1).max(8),
  periods: z.int().min(1).max(8),
  periodLengthMs: Ms,
  running: z.boolean(),
  /** Time played in the period at `at`. */
  periodElapsedMs: Ms,
  /** In a break, what's left of it at `at`; otherwise null. */
  breakRemainingMs: Ms.nullable(),
  teams: z.strictObject({ home: LiveTeam, away: LiveTeam }),
  score: z.strictObject({ home: z.int().min(0).max(999), away: z.int().min(0).max(999) }),
  suspensions: z.array(LiveSuspension).max(24),
  goals: z.array(LiveGoal).max(60),
  /** Each team's shoot-outs, scored or not, in order; null before a shootout. */
  shootout: z.strictObject({ home: z.array(z.boolean()).max(40), away: z.array(z.boolean()).max(40) }).nullable(),
  venue: z.string().trim().min(1).max(120).nullable(),
  competition: z.string().trim().min(1).max(120).nullable(),
});

export type LivePhase = (typeof LIVE_PHASES)[number];
export type LiveState = z.infer<typeof LiveState>;
export type LiveSuspension = z.infer<typeof LiveSuspension>;

/** What the display shows at `nowMs`, counted on from the snapshot. */
export interface LiveView {
  /** Time left in the period (counting down). */
  periodRemainingMs: number;
  periodElapsedMs: number;
  breakRemainingMs: number | null;
  suspensions: (LiveSuspension & { remainingNowMs: number })[];
}

/**
 * Counts the snapshot on to `nowMs` (epoch ms, on the same clock as `at`): the period clock and
 * the suspensions run only while the clock runs; a break counts down regardless. A suspension
 * that has run out stays at zero until the next snapshot drops it, so the player isn't shown
 * as back on before the watch says so.
 */
export function liveView(state: LiveState, nowMs: number): LiveView {
  const since = Math.max(0, nowMs - Date.parse(state.at));
  const playing = state.phase === "playing" && state.running;
  const elapsed = Math.min(state.periodLengthMs, state.periodElapsedMs + (playing ? since : 0));
  return {
    periodElapsedMs: elapsed,
    periodRemainingMs: Math.max(0, state.periodLengthMs - elapsed),
    breakRemainingMs: state.breakRemainingMs === null ? null : Math.max(0, state.breakRemainingMs - since),
    suspensions: state.suspensions.map((s) => ({ ...s, remainingNowMs: Math.max(0, s.remainingMs - (playing ? since : 0)) })),
  };
}

/** A clock for the display: 754000 → "12:34", rounded up so it reaches 0:00 only when time's up. */
export function formatCountdown(ms: number): string {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
