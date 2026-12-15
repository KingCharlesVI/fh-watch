import { describe, expect, it } from "vitest";
import { LiveState, formatCountdown, liveView } from "../src/live.js";

const at = "2026-12-19T14:00:00.000Z";
const T0 = Date.parse(at);

const state = (over: Partial<LiveState> = {}): LiveState =>
  LiveState.parse({
    matchId: "0192a1b4-7c3e-7d2a-9f10-3b5e8c1d2a47",
    at,
    phase: "playing",
    period: 2,
    periods: 4,
    periodLengthMs: 900_000,
    running: true,
    periodElapsedMs: 600_000,
    breakRemainingMs: null,
    teams: { home: { name: "Hawks M1", color: "#1D4ED8" }, away: { name: "Reading M1", color: "#DC2626" } },
    score: { home: 2, away: 1 },
    suspensions: [{ team: "away", player: 4, color: "yellow", remainingMs: 20_000, totalMs: 300_000 }],
    goals: [{ team: "home", player: 9, period: 1, clockMs: 412_000 }],
    shootout: null,
    venue: null,
    competition: null,
    ...over,
  });

describe("liveView", () => {
  it("counts the clock and suspensions on while the clock runs", () => {
    const v = liveView(state(), T0 + 30_000);
    expect(v.periodElapsedMs).toBe(630_000);
    expect(v.periodRemainingMs).toBe(270_000);
    expect(v.suspensions[0]!.remainingNowMs).toBe(0);
  });

  it("holds them while the clock is stopped, and never runs past full time", () => {
    expect(liveView(state({ running: false }), T0 + 30_000)).toMatchObject({ periodRemainingMs: 300_000 });
    expect(liveView(state({ running: false }), T0 + 30_000).suspensions[0]!.remainingNowMs).toBe(20_000);
    expect(liveView(state(), T0 + 3_600_000).periodRemainingMs).toBe(0);
  });

  it("counts a break down whatever the clock", () => {
    const v = liveView(state({ phase: "break", running: false, periodElapsedMs: 900_000, breakRemainingMs: 120_000 }), T0 + 50_000);
    expect(v.breakRemainingMs).toBe(70_000);
    expect(v.periodRemainingMs).toBe(0);
  });

  it("ignores a display clock that's behind the watch's", () => {
    expect(liveView(state(), T0 - 5_000).periodElapsedMs).toBe(600_000);
  });
});

describe("LiveState", () => {
  it("refuses fields it doesn't know", () => {
    expect(LiveState.safeParse({ ...state(), extra: 1 }).success).toBe(false);
  });
});

it("formatCountdown rounds up to the second", () => {
  expect(formatCountdown(754_000)).toBe("12:34");
  expect(formatCountdown(999)).toBe("0:01");
  expect(formatCountdown(0)).toBe("0:00");
  expect(formatCountdown(-5)).toBe("0:00");
});
