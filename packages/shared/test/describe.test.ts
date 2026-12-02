import { describe, expect, it } from "vitest";
import { CARD_REASONS, describeEvent, eventTime, formatDuration, matchMinute, periodLabel } from "../src/describe.js";
import { leagueMatch, shootoutMatch } from "./fixtures.js";

describe("periodLabel", () => {
  it.each([
    [4, 2, "Q2"],
    [2, 1, "H1"],
    [3, 3, "P3"],
  ])("%i periods, period %i → %s", (periods, period, label) => {
    expect(periodLabel(periods, period)).toBe(label);
  });
});

describe("matchMinute", () => {
  const halves = { periodLengthSec: 35 * 60 };
  it.each([
    [1, 0, "1'"],
    [1, 60_000, "1'"],
    [1, 61_000, "2'"],
    [1, 35 * 60_000, "35'"],
    [2, 0, "35'"],
    [2, 27 * 60_000 + 30_000, "63'"],
    [1, 35 * 60_000 + 20_000, "35+1'"],
    [2, 37 * 60_000 + 1_000, "70+3'"],
  ])("period %i at %i ms → %s", (period, clockMs, text) => {
    expect(matchMinute(period, clockMs, halves)).toBe(text);
  });
});

describe("formatDuration", () => {
  it("uses minutes when whole", () => {
    expect(formatDuration(300)).toBe("5 min");
    expect(formatDuration(90)).toBe("90 s");
  });
});

describe("describeEvent and eventTime", () => {
  it("describes every event in the league fixture", () => {
    const m = leagueMatch();
    const lines = m.events.map((e) => `${eventTime(e, m.settings)} | ${describeEvent(e, m.settings)}`);
    expect(lines).toEqual([
      "1' | Start of Q1",
      "7' | Goal",
      "9' | Yellow card (5 min)",
      "11' | PC",
      "11' | Goal (PC)",
      "14' | Back on",
      "15' | End of Q1",
      "15' | Start of Q2",
      "17' | Clock stopped (injury)",
      "17' | Clock restarted",
      "20' | Goal",
      "20' | Cancelled event 11",
      "24' | PS scored",
      "24' | Goal (PS)",
      "25' | Green card (2 min)",
      "27' | Back on",
      "30' | End of Q2",
      "30' | Start of Q3",
      "34' | Red card",
      "45' | End of Q3",
      "45' | Start of Q4",
      "47' | PC",
      "60' | End of Q4",
      " | Floodlights on pitch 1 failed briefly at half time.",
    ]);
  });

  it("marks shootout attempts", () => {
    const m = shootoutMatch();
    const e = m.events.find((x) => x.seq === 9)!;
    expect([eventTime(e, m.settings), describeEvent(e, m.settings)]).toEqual(["SO", "Shootout round 2: missed"]);
  });

  it("marks cards and forfeits in the shootout", () => {
    const m = shootoutMatch();
    const card = { seq: 15, type: "card", team: "home", color: "red", period: 2, clockMs: 2100000, shootout: true } as const;
    expect([eventTime(card, m.settings), describeEvent(card, m.settings)]).toEqual(["SO", "Red card (shootout)"]);
    const forfeit = { seq: 16, type: "shootout_attempt", team: "home", round: 5, scored: false, forfeit: true } as const;
    expect(describeEvent(forfeit, m.settings)).toBe("Shootout round 5: forfeited");
  });
});

describe("card reasons", () => {
  it("adds the reason to a card's description", () => {
    const m = leagueMatch();
    const card = m.events.find((e) => e.type === "card")!;
    expect(describeEvent({ ...card, reason: "dissent" } as typeof card, m.settings)).toBe("Yellow card (5 min): dissent");
    expect(describeEvent({ ...card, color: "red", durationSec: undefined, reason: "physical" } as typeof card, m.settings)).toBe("Red card: physical misconduct");
  });

  it("has a label for every reason", () => {
    expect(Object.keys(CARD_REASONS)).toEqual(["danger", "breakdown", "physical", "dissent", "other"]);
  });
});
