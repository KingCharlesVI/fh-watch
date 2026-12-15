import { describeEvent } from "./describe.js";
import type { MatchDocument, MatchEvent, TeamSide } from "./schema.js";
import { activeEvents, sortChronologically } from "./summary.js";

/**
 * A match's video (a YouTube upload, a Veo recording, a video file) and where its key moments
 * are in it. Times here are always the video's own: seconds from the start of the recording,
 * which runs through stoppages and breaks, and may start well before the first whistle. The
 * match clock can't give them, so they're worked out from when each event was recorded on the
 * watch, from the moment each period started in the video, and can be set by hand.
 */

/** Where in the video a period started: the umpire says, once per period (or just the first). */
export interface VideoPeriodStart {
  period: number;
  /** Seconds into the video. */
  atSec: number;
}

/** A moment set by hand: event `seq` is `atSec` seconds into the video. */
export interface VideoMomentTime {
  seq: number;
  atSec: number;
}

export type VideoProvider = "youtube" | "veo" | "file" | "other";

export interface MatchVideo {
  url: string;
  provider: VideoProvider;
  periodStarts: VideoPeriodStart[];
  moments: VideoMomentTime[];
  updatedAt: string;
}

/** What a match's video is set to. */
export interface MatchVideoInput {
  url: string;
  periodStarts: VideoPeriodStart[];
  moments: VideoMomentTime[];
}

/** The longest a video may be: 12 hours, a whole day's tournament recording. */
export const VIDEO_MAX_SEC = 12 * 60 * 60;
export const VIDEO_URL_MAX = 500;

export type VideoMomentKind = "goal" | "card" | "penalty_stroke";

export interface VideoMoment {
  seq: number;
  kind: VideoMomentKind;
  team: TeamSide;
  player: number | null;
  /** "Goal (PC)", "Yellow card (5 min)", "PS missed". */
  label: string;
  /** For a card, its colour. */
  cardColor: "green" | "yellow" | "red" | null;
  /** Seconds into the video, or null if it can't be worked out (no period start for it yet). */
  atSec: number | null;
  /** True when set by hand, false when worked out. */
  exact: boolean;
}

/**
 * The key moments: goals, cards and penalty strokes, in match order. A stroke that was scored is
 * already there as its goal (method `ps`), so only missed strokes are listed as strokes.
 */
export function videoMoments(doc: MatchDocument, video: Pick<MatchVideo, "periodStarts" | "moments"> | null): VideoMoment[] {
  const active = activeEvents(doc);
  const set = new Map((video?.moments ?? []).map((m) => [m.seq, m.atSec]));
  const starts = video?.periodStarts ?? [];
  const keys = sortChronologically(active).filter(
    (e): e is Extract<MatchEvent, { type: VideoMomentKind }> => e.type === "goal" || e.type === "card" || (e.type === "penalty_stroke" && !e.scored),
  );
  return keys.map((e) => {
    const manual = set.get(e.seq);
    return {
      seq: e.seq,
      kind: e.type,
      team: e.team,
      player: "player" in e && e.player !== undefined ? e.player : null,
      label: describeEvent(e, doc.settings),
      cardColor: e.type === "card" ? e.color : null,
      atSec: manual ?? estimateVideoTime(active, e, starts),
      exact: manual !== undefined,
    };
  });
}

/**
 * When `event` happened, in seconds into the video. Measured on the wall clock from the start of
 * the latest period at or before it whose start in the video is known, so stoppages and breaks
 * count as they do in the recording. An event with no wall time (added on the phone or website)
 * is placed from the last event before it in its period that has one, plus the match clock between
 * them. A match recorded without the watch has no wall times at all: there, an event is placed
 * from its own period's start by the match clock, and isn't placed if that period's start isn't known.
 */
export function estimateVideoTime(active: readonly MatchEvent[], event: MatchEvent, starts: readonly VideoPeriodStart[]): number | null {
  const period = "period" in event && event.period !== undefined ? event.period : null;
  if (period === null) return null;
  const known = [...starts].filter((s) => s.period <= period).sort((a, b) => b.period - a.period);
  const wall = wallTimeOf(active, event);
  for (const anchor of known) {
    const start = active.find((e) => e.type === "period_start" && e.period === anchor.period);
    const startWall = start?.wallTime ? Date.parse(start.wallTime) : null;
    if (wall !== null && startWall !== null) return round(anchor.atSec + (wall - startWall) / 1000);
    // No wall times: only the match clock within the event's own period will do.
    if (anchor.period === period && "clockMs" in event && event.clockMs !== undefined) return round(anchor.atSec + event.clockMs / 1000);
  }
  return null;
}

/** The event's wall time in epoch ms, or one worked out from an earlier event in its period. */
function wallTimeOf(active: readonly MatchEvent[], event: MatchEvent): number | null {
  if (event.wallTime) return Date.parse(event.wallTime);
  if (!("period" in event) || event.period === undefined || !("clockMs" in event) || event.clockMs === undefined) return null;
  const { period, clockMs } = event;
  let best: { wall: number; clockMs: number } | null = null;
  for (const e of active) {
    if (!e.wallTime || !("period" in e) || e.period !== period || !("clockMs" in e) || e.clockMs === undefined || e.clockMs > clockMs) continue;
    if (!best || e.clockMs >= best.clockMs) best = { wall: Date.parse(e.wallTime), clockMs: e.clockMs };
  }
  return best ? best.wall + (clockMs - best.clockMs) : null;
}

const round = (sec: number) => Math.max(0, Math.round(sec));

/** Which kind of video a link is, and for YouTube, the video's id. */
export function videoSource(url: string): { provider: VideoProvider; youtubeId: string | null } {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { provider: "other", youtubeId: null };
  }
  const host = u.hostname.replace(/^(www|m)\./, "").toLowerCase();
  const id = (s: string | null | undefined) => (s && /^[\w-]{11}$/.test(s) ? s : null);
  if (host === "youtu.be") return { provider: "youtube", youtubeId: id(u.pathname.slice(1).split("/")[0]) };
  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const path = u.pathname.split("/").filter(Boolean);
    const youtubeId = path[0] === "watch" ? id(u.searchParams.get("v")) : ["embed", "live", "shorts", "v"].includes(path[0] ?? "") ? id(path[1]) : null;
    return { provider: "youtube", youtubeId };
  }
  if (host === "veo.co" || host.endsWith(".veo.co")) return { provider: "veo", youtubeId: null };
  if (/\.(mp4|webm|m4v|mov)$/i.test(u.pathname)) return { provider: "file", youtubeId: null };
  return { provider: "other", youtubeId: null };
}

/** Problems with a video link, or null if it's fine. */
export function videoUrlProblem(url: string): string | null {
  if (url.length > VIDEO_URL_MAX) return `Use a link of at most ${VIDEO_URL_MAX} characters.`;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return "That isn't a web address.";
  }
  if (u.protocol !== "https:") return "Use an https:// link.";
  const source = videoSource(url);
  if (source.provider === "youtube" && !source.youtubeId) return "That YouTube link doesn't name a video.";
  return null;
}

/**
 * A link that opens the video at `atSec`, where the site has one: YouTube's `t`, a file's
 * media fragment. Veo and other sites have no such link, so theirs opens at the start.
 */
export function videoLinkAt(url: string, atSec: number): string {
  const { provider, youtubeId } = videoSource(url);
  const t = Math.max(0, Math.floor(atSec));
  if (provider === "youtube" && youtubeId) return `https://www.youtube.com/watch?v=${youtubeId}&t=${t}s`;
  if (provider === "file") return `${url.split("#")[0]}#t=${t}`;
  return url;
}

/** Whether a link opens straight at a moment (see videoLinkAt). */
export const videoCanSeek = (url: string) => {
  const { provider, youtubeId } = videoSource(url);
  return (provider === "youtube" && youtubeId !== null) || provider === "file";
};

/** 75 → "1:15", 3723 → "1:02:03". */
export function formatVideoTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** "1:15", "1:02:03", "75" or "1h2m3s" → seconds; null if it isn't a time. */
export function parseVideoTime(text: string): number | null {
  const t = text.trim().toLowerCase();
  if (!t) return null;
  let sec: number;
  const units = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(t);
  if (/^\d+$/.test(t)) sec = Number(t);
  else if (/^\d+(:\d{1,2}){1,2}$/.test(t)) {
    const parts = t.split(":").map(Number);
    if (parts.slice(1).some((p) => p > 59)) return null;
    sec = parts.reduce((total, p) => total * 60 + p, 0);
  } else if (units && (units[1] || units[2] || units[3])) sec = Number(units[1] ?? 0) * 3600 + Number(units[2] ?? 0) * 60 + Number(units[3] ?? 0);
  else return null;
  return sec <= VIDEO_MAX_SEC ? sec : null;
}
