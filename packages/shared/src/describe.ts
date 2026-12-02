import type { CardReason, MatchEvent, MatchSettings } from "./schema.js";

/** "Q2" for quarters, "H1"/"H2" for halves, "P3" otherwise. */
export function periodLabel(periods: number, period: number): string {
  if (periods === 4) return `Q${period}`;
  if (periods === 2) return `H${period}`;
  return `P${period}`;
}

/** 120 → "2 min", 90 → "90 s". */
export function formatDuration(sec: number): string {
  return sec % 60 === 0 ? `${sec / 60} min` : `${sec} s`;
}

const capitalize = (s: string) => s[0]!.toUpperCase() + s.slice(1);

/** What each card reason is called, in the order the apps offer them. */
export const CARD_REASONS: Record<CardReason, string> = {
  danger: "Danger",
  breakdown: "Breakdown of play",
  physical: "Physical misconduct",
  dissent: "Dissent",
  other: "Other",
};

/** Plain-English description of an event, for timelines and reports. Team and player are shown separately. */
export function describeEvent(event: MatchEvent, settings: Pick<MatchSettings, "periods">): string {
  switch (event.type) {
    case "period_start":
      return `Start of ${periodLabel(settings.periods, event.period)}`;
    case "period_end":
      return `End of ${periodLabel(settings.periods, event.period)}`;
    case "clock_stop":
      return event.reason ? `Clock stopped (${event.reason})` : "Clock stopped";
    case "clock_resume":
      return "Clock restarted";
    case "goal":
      return event.method === "pc" ? "Goal (PC)" : event.method === "ps" ? "Goal (PS)" : "Goal";
    case "card": {
      const color = capitalize(event.color);
      const card = event.shootout ? `${color} card (shootout)` : event.durationSec === undefined ? `${color} card` : `${color} card (${formatDuration(event.durationSec)})`;
      return event.reason ? `${card}: ${CARD_REASONS[event.reason].toLowerCase()}` : card;
    }
    case "card_end":
      return "Back on";
    case "penalty_corner":
      return "PC";
    case "penalty_stroke":
      return event.scored ? "PS scored" : "PS missed";
    case "shootout_attempt":
      return `Shootout round ${event.round}: ${event.forfeit ? "forfeited" : event.scored ? "scored" : "missed"}`;
    case "void":
      return `Cancelled event ${event.refSeq}`;
    case "note":
      return event.text;
  }
}

/**
 * The minute of the match a moment falls in, counted through the whole game with breaks left out,
 * as football counts it: 0:00–1:00 is 1', 6:52 is 7', and 4:50 into the second of four 15-minute
 * quarters is 20'. A clock run past the end of its period reads "15+1'", so it never looks like
 * the next period's minutes.
 */
export function matchMinute(period: number, clockMs: number, settings: Pick<MatchSettings, "periodLengthSec">): string {
  const lengthMs = settings.periodLengthSec * 1000;
  const minute = (ms: number) => Math.max(1, Math.ceil(ms / 60_000));
  const before = (period - 1) * lengthMs;
  if (clockMs > lengthMs) return `${minute(before + lengthMs)}+${minute(clockMs - lengthMs)}'`;
  return `${minute(before + clockMs)}'`;
}

/** "20'" (see matchMinute), "SO" for shootout attempts and cards, "" for untimed events. */
export function eventTime(event: MatchEvent, settings: Pick<MatchSettings, "periods" | "periodLengthSec">): string {
  if (event.type === "shootout_attempt" || (event.type === "card" && event.shootout)) return "SO";
  if (!("period" in event) || event.period === undefined) return "";
  return "clockMs" in event && event.clockMs !== undefined ? matchMinute(event.period, event.clockMs, settings) : periodLabel(settings.periods, event.period);
}
