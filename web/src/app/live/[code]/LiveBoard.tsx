"use client";

import { type LiveFeed, type LiveState, formatCountdown, liveView, matchMinute, periodLabel } from "@fh/shared";
import { Maximize } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** How often the display asks for news. The clock itself is counted here, every quarter second. */
const POLL_MS = 2_000;
const TICK_MS = 250;
/** Without an answer for this long, the display says it's showing what it last heard. */
const OFFLINE_AFTER_MS = 10_000;

type Side = "home" | "away";

/**
 * The display itself: full screen, dark, readable from the dugout. It asks the API every two
 * seconds for the umpire's latest snapshot and counts the clock and suspensions on from it, on the
 * server's clock (the tablet's own may be out), so a dropped connection only delays news of a goal or
 * a card, not the clock.
 */
export function LiveBoard({ code }: { code: string }) {
  const [feed, setFeed] = useState<LiveFeed | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [lastOk, setLastOk] = useState<number | null>(null);
  const offset = useRef(0);
  const [, setTick] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);

  // Polls for the latest snapshot, one request at a time.
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const poll = async () => {
      const sent = Date.now();
      try {
        const res = await fetch(`/v1/live/${code}`, { cache: "no-store" });
        if (res.status === 404) {
          setProblem("There's no display at this address. Check it in the phone app, under Dugout display.");
        } else if (res.ok) {
          const next = (await res.json()) as LiveFeed;
          const received = Date.now();
          // The server's time is from about halfway through the request.
          offset.current = Date.parse(next.serverTime) - (sent + received) / 2;
          if (live) {
            setFeed(next);
            setProblem(null);
            setLastOk(received);
          }
        }
      } catch {
        // Offline: keep counting from what we have.
      }
      if (live) timer = setTimeout(poll, POLL_MS);
    };
    void poll();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [code]);

  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  // Keeps the screen on (Safari on iPad from iPadOS 16.4), and again after coming back to the tab.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const request = () => {
      if (document.visibilityState === "visible" && "wakeLock" in navigator) {
        navigator.wakeLock
          .request("screen")
          .then((l) => {
            lock = l;
          })
          .catch(() => {});
      }
    };
    request();
    document.addEventListener("visibilitychange", request);
    return () => {
      document.removeEventListener("visibilitychange", request);
      void lock?.release().catch(() => {});
    };
  }, []);

  useEffect(() => {
    const onChange = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const now = Date.now() + offset.current;
  const offline = lastOk !== null && Date.now() - lastOk > OFFLINE_AFTER_MS;
  const state = feed?.state ?? null;

  return (
    <div ref={root} className="fixed inset-0 z-[100] flex flex-col overflow-hidden bg-[#06100b] text-white select-none">
      {state ? <Board state={state} now={now} /> : <Waiting problem={problem} loading={feed === null && !problem} />}

      <footer className="flex items-center justify-between gap-4 px-6 pb-4 text-sm text-white/50">
        <span className="flex items-center gap-2">
          <span className={cn("size-2 rounded-full", offline || problem ? "bg-amber-400" : "bg-emerald-400")} />
          {offline
            ? "Can't reach the server. The clock carries on; goals and cards show once it's back."
            : feed?.updatedAt && state
              ? `Last heard from the umpire's watch ${ago(now - Date.parse(feed.updatedAt))}`
              : "FH Match Centre dugout display"}
        </span>
        {!fullscreen && (
          <button
            type="button"
            onClick={() => void root.current?.requestFullscreen?.().catch(() => {})}
            className="flex items-center gap-1.5 rounded-md border border-white/20 px-3 py-1.5 text-white/70 hover:bg-white/10"
          >
            <Maximize className="size-4" /> Full screen
          </button>
        )}
      </footer>
    </div>
  );
}

function ago(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s} s ago`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
}

function Waiting({ problem, loading }: { problem: string | null; loading: boolean }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
      <p className="font-heading text-5xl font-extrabold font-stretch-75% uppercase sm:text-7xl">{loading ? "Connecting…" : "Waiting for the match"}</p>
      <p className="max-w-xl text-lg text-white/60">
        {problem ?? "The clock and score appear here as soon as the umpire's watch starts the match."}
      </p>
    </div>
  );
}

/** What the clock is doing, in words: "Q2", "Half time", "Full time". */
function phaseLabel(s: LiveState): string {
  const p = (n: number) => periodLabel(s.periods, n);
  switch (s.phase) {
    case "ready":
      return "Kick-off soon";
    case "playing":
      return p(s.period);
    case "break":
      return isHalfTime(s.periods, s.period) ? "Half time" : `End of ${p(s.period)}`;
    case "next_period":
      return `${p(s.period)} next`;
    case "full_time":
      return "Full time";
    case "shootout":
      return "Shootout";
    case "ended":
      return "Full time";
  }
}

/** The middle break of an even number of periods. */
const isHalfTime = (periods: number, after: number) => periods % 2 === 0 && after === periods / 2;

function Board({ state: s, now }: { state: LiveState; now: number }) {
  const view = liveView(s, now);
  const inBreak = s.phase === "break" && view.breakRemainingMs !== null;
  const clock =
    s.phase === "playing"
      ? formatCountdown(view.periodRemainingMs)
      : inBreak
        ? formatCountdown(view.breakRemainingMs!)
        : s.phase === "next_period" || s.phase === "ready"
          ? formatCountdown(s.periodLengthMs)
          : null;
  const timeOff = s.phase === "playing" && !s.running && view.periodRemainingMs > 0;
  const where = [s.competition, s.venue].filter(Boolean).join(" · ");

  return (
    <div className="flex flex-1 flex-col px-6 pt-5 sm:px-10">
      {where && <p className="text-center text-lg text-white/60 uppercase">{where}</p>}

      <div className="grid flex-1 grid-cols-[1fr_auto_1fr] items-start gap-4 pt-4 sm:gap-10">
        <TeamColumn state={s} side="home" view={view} />

        <div className="flex flex-col items-center gap-2 pt-2">
          <span className="font-heading text-3xl font-extrabold font-stretch-75% text-emerald-300 uppercase sm:text-5xl">{phaseLabel(s)}</span>
          {clock !== null && (
            <span className={cn("font-mono text-[clamp(4rem,14vw,12rem)] leading-none font-semibold tabular-nums", (timeOff || inBreak) && "text-white/70")}>{clock}</span>
          )}
          {timeOff && <span className="animate-pulse rounded-md bg-amber-400 px-4 py-1 text-2xl font-bold text-black uppercase">Time off</span>}
          {inBreak && <span className="text-2xl text-white/60 uppercase">Break</span>}
          {s.phase === "playing" && s.running && view.periodRemainingMs === 0 && (
            <span className="rounded-md bg-white px-4 py-1 text-2xl font-bold text-black uppercase">Time up</span>
          )}
          {s.shootout && <Shootout state={s} />}
        </div>

        <TeamColumn state={s} side="away" view={view} />
      </div>
    </div>
  );
}

function TeamColumn({ state: s, side, view }: { state: LiveState; side: Side; view: ReturnType<typeof liveView> }) {
  const team = s.teams[side];
  const right = side === "away";
  const suspensions = view.suspensions.filter((x) => x.team === side).sort((a, b) => a.remainingNowMs - b.remainingNowMs);
  const goals = s.goals.filter((g) => g.team === side);
  const paused = !(s.phase === "playing" && s.running);
  return (
    <div className={cn("flex min-w-0 flex-col gap-4", right ? "items-end text-right" : "items-start")}>
      <div className="h-2 w-full rounded-full" style={{ background: team.color }} />
      <h2 className="font-heading text-3xl leading-tight font-extrabold font-stretch-85% wrap-break-word sm:text-5xl">{team.name}</h2>
      <span className="font-score text-[clamp(6rem,18vw,16rem)] leading-[0.85]">{s.score[side]}</span>

      {suspensions.length > 0 && (
        <ul className={cn("flex flex-col gap-2", right && "items-end")} aria-label={`${team.name} suspensions`}>
          {suspensions.map((x, i) => {
            const due = x.remainingNowMs === 0;
            return (
              <li key={`${x.player}-${i}`} className={cn("flex items-center gap-3 rounded-lg bg-white/10 px-4 py-2 text-3xl sm:text-4xl", due && "animate-pulse bg-white text-black")}>
                {x.color === "green" ? (
                  <span className="h-6 w-7 bg-green-500 [clip-path:polygon(50%_0,100%_100%,0_100%)]" />
                ) : (
                  <span className="h-8 w-6 rounded-sm bg-yellow-400" />
                )}
                <span className="font-semibold">{x.player === null ? "Player" : `#${x.player}`}</span>
                <span className="font-mono tabular-nums">{due ? "Back on" : formatCountdown(x.remainingNowMs)}</span>
                {paused && !due && <span className="text-base text-white/50 uppercase">paused</span>}
              </li>
            );
          })}
        </ul>
      )}

      {goals.length > 0 && (
        <p className="text-xl text-white/70 sm:text-2xl">
          {goals.map((g) => `${g.player === null ? "Goal" : `#${g.player}`} ${matchMinute(g.period, g.clockMs, { periodLengthSec: s.periodLengthMs / 1000 })}`).join(" · ")}
        </p>
      )}
    </div>
  );
}

function Shootout({ state: s }: { state: LiveState }) {
  const row = (side: Side) => (
    <div className="flex gap-2">
      {s.shootout![side].map((scored, i) => (
        <span key={i} className={cn("size-6 rounded-full", scored ? "bg-white" : "border-2 border-white/40")} />
      ))}
    </div>
  );
  const goals = (side: Side) => s.shootout![side].filter(Boolean).length;
  return (
    <div className="mt-4 flex flex-col items-center gap-3">
      <span className="font-score text-6xl">
        {goals("home")}–{goals("away")}
      </span>
      {row("home")}
      {row("away")}
    </div>
  );
}
