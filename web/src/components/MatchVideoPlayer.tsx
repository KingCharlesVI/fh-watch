"use client";

import { type VideoMoment, formatVideoTime, videoLinkAt, videoSource } from "@fh/shared";
import { ExternalLink, Play } from "lucide-react";
import { type CSSProperties, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { VideoEmbed, type VideoControls, canEmbed } from "./VideoEmbed";

type Teams = Record<"home" | "away", { name: string; color: string }>;

/** Seconds of video before each moment, so it can be seen coming. */
export const LEAD_IN_SEC = 5;

/**
 * A match's video with its key moments beside it, at their times in the video (not the match
 * clock's: the recording runs through stoppages and breaks). A YouTube video or a video file
 * plays here, and each moment jumps to its place; other sites (Veo) can't be played inside
 * another page or opened at a time, so the moments' times are listed to skip to there.
 */
export function MatchVideoPlayer({ url, moments, teams }: { url: string; moments: VideoMoment[]; teams: Teams }) {
  const player = useRef<VideoControls>(null);
  const box = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState<number | null>(null);
  const timed = moments.filter((m): m is VideoMoment & { atSec: number } => m.atSec !== null);
  const embedded = canEmbed(url);
  const { provider } = videoSource(url);

  function seek(m: VideoMoment & { atSec: number }) {
    setCurrent(m.seq);
    player.current?.seek(Math.max(0, m.atSec - LEAD_IN_SEC));
    box.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[1.6fr_1fr]">
      <div ref={box}>
        {embedded ? (
          <VideoEmbed url={url} ref={player} />
        ) : (
          <div className="flex flex-col items-start gap-3 rounded-lg border bg-card p-5">
            <p className="text-sm text-muted-foreground">
              {provider === "veo" ? "The video is on Veo, which plays it on its own site." : "The video is on another site."} Skip to the times listed here.
            </p>
            <Button asChild>
              <a href={url} target="_blank" rel="noopener noreferrer">
                <ExternalLink /> Watch on {provider === "veo" ? "Veo" : new URL(url).hostname.replace(/^www\./, "")}
              </a>
            </Button>
          </div>
        )}
      </div>

      <div className="rounded-lg border bg-card">
        <h3 className="section-title border-b px-4 py-3 text-base text-muted-foreground">Key moments</h3>
        {timed.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">No goals, cards or strokes placed in the video yet.</p>
        ) : (
          <ol className="max-h-[28rem] divide-y overflow-y-auto">
            {timed.map((m) => {
              const team = teams[m.team];
              const body = (
                <>
                  <span className="w-16 shrink-0 font-mono text-sm font-semibold">{formatVideoTime(m.atSec)}</span>
                  <MomentMarker moment={m} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold">{m.label}</span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {team.name}
                      {m.player !== null && ` · #${m.player}`}
                    </span>
                  </span>
                </>
              );
              const style = { borderLeftColor: team.color } as CSSProperties;
              const row = "flex w-full items-center gap-3 border-l-[5px] px-4 py-2.5 text-left";
              return (
                <li key={m.seq}>
                  {embedded ? (
                    <button
                      type="button"
                      onClick={() => seek(m)}
                      className={cn(row, "hover:bg-muted", current === m.seq && "bg-muted")}
                      style={style}
                      aria-label={`Play from ${formatVideoTime(m.atSec)}: ${m.label}, ${team.name}`}
                    >
                      {body}
                      <Play aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    </button>
                  ) : (
                    <a href={videoLinkAt(url, m.atSec)} target="_blank" rel="noopener noreferrer" className={cn(row, "text-foreground no-underline hover:bg-muted hover:no-underline")} style={style}>
                      {body}
                    </a>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}

/** Hockey's card shapes, as in the timeline: a green triangle, a yellow rectangle, a red circle. */
export function MomentMarker({ moment: m }: { moment: Pick<VideoMoment, "kind" | "cardColor"> }) {
  return (
    <span aria-hidden className="flex w-5 shrink-0 justify-center">
      {m.kind === "goal" ? (
        <span className="size-3 rounded-full bg-foreground" />
      ) : m.cardColor === "green" ? (
        <span className="h-3.5 w-4 bg-green-600 [clip-path:polygon(50%_0,100%_100%,0_100%)]" />
      ) : m.cardColor === "yellow" ? (
        <span className="h-4 w-3 rounded-xs bg-yellow-400" />
      ) : m.cardColor === "red" ? (
        <span className="size-3.5 rounded-full bg-red-600" />
      ) : (
        <span className="text-[0.65rem] font-bold text-muted-foreground">PS</span>
      )}
    </span>
  );
}
