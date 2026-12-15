"use client";

import { type MatchVideoInput, formatVideoTime, parseVideoTime, periodLabel, videoMoments, videoUrlProblem } from "@fh/shared";
import { Clock, Play, Trash2, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { type CSSProperties, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { saveVideo } from "@/app/actions/matches";
import { LEAD_IN_SEC, MomentMarker } from "@/components/MatchVideoPlayer";
import { VideoEmbed, type VideoControls, canEmbed } from "@/components/VideoEmbed";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FullMatch } from "@/lib/types";

type Times = Record<number, string>;


/**
 * The video's link, where each period started in it, and any moment that needs placing by hand.
 * Every moment's time is worked out from the period starts and when the watch recorded it, so
 * giving where the first period started is usually enough; a moment that's out (a camera
 * restarted, an event entered late) can be set exactly, from the time the video is at.
 */
export function VideoEditor({ data }: { data: FullMatch }) {
  const { document: doc, video } = data;
  const id = data.match.id;
  const router = useRouter();
  const player = useRef<VideoControls>(null);
  const [pending, startTransition] = useTransition();
  const [url, setUrl] = useState(video?.url ?? "");
  const [starts, setStarts] = useState<Times>(() => Object.fromEntries((video?.periodStarts ?? []).map((p) => [p.period, formatVideoTime(p.atSec)])));
  const [times, setTimes] = useState<Times>(() => Object.fromEntries((video?.moments ?? []).map((m) => [m.seq, formatVideoTime(m.atSec)])));
  const [error, setError] = useState<string | null>(null);

  const urlProblem = url.trim() ? videoUrlProblem(url.trim()) : null;
  const playable = !urlProblem && url.trim() !== "" && canEmbed(url.trim());

  // What's typed, read: null where a box is empty, NaN where it isn't a time.
  const read = (t: Times) =>
    Object.entries(t)
      .filter(([, v]) => v.trim() !== "")
      .map(([k, v]) => ({ key: Number(k), atSec: parseVideoTime(v) ?? Number.NaN }));
  const periodStarts = read(starts).map((s) => ({ period: s.key, atSec: s.atSec }));
  const moments = read(times).map((m) => ({ seq: m.key, atSec: m.atSec }));
  const invalid = [...periodStarts, ...moments].some((t) => Number.isNaN(t.atSec));

  // Each moment's time from the period starts alone: what a time set by hand replaces.
  const validStarts = periodStarts.filter((p) => !Number.isNaN(p.atSec));
  const startsKey = JSON.stringify(validStarts);
  const worked = useMemo(() => videoMoments(doc, { periodStarts: JSON.parse(startsKey) as typeof validStarts, moments: [] }), [doc, startsKey]);

  /** Puts the video's current time in a box, or says how to get one. */
  function fromVideo(set: (value: string) => void) {
    const now = player.current?.currentTime();
    if (now === null || now === undefined) {
      toast.info("Play the video, pause it where it happens, then try again.");
      return;
    }
    set(formatVideoTime(now));
  }

  function save() {
    setError(null);
    const input: MatchVideoInput = { url: url.trim(), periodStarts, moments };
    startTransition(async () => {
      const res = await saveVideo(id, input);
      if (res.ok) {
        toast.success("Video saved.");
        router.refresh();
      } else setError([res.error, ...(res.details ?? [])].join(" "));
    });
  }

  function remove() {
    if (!window.confirm("Take the video off this match?")) return;
    startTransition(async () => {
      const res = await saveVideo(id, null);
      if (res.ok) router.push(`/matches/${id}`);
      else setError(res.error);
    });
  }

  const periodsPlayed = [...new Set(doc.events.filter((e) => e.type === "period_start").map((e) => e.period))].sort((a, b) => a - b);
  const label = (p: number) => periodLabel(doc.settings.periods, p);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>The video</CardTitle>
          <CardDescription>A YouTube or Veo link, or a link to a video file (.mp4). YouTube videos and files play on the match page; Veo&apos;s open on Veo.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid max-w-2xl gap-2">
            <Label htmlFor="video-url">Link</Label>
            <Input id="video-url" type="url" inputMode="url" placeholder="https://youtu.be/…" value={url} onChange={(e) => setUrl(e.target.value)} aria-invalid={!!urlProblem} />
            {urlProblem && <p className="text-sm text-destructive">{urlProblem}</p>}
          </div>
          {playable && (
            <div className="max-w-3xl">
              <VideoEmbed url={url.trim()} ref={player} />
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>When each period started</CardTitle>
          <CardDescription>
            Where in the video the first whistle went, as minutes and seconds (1:02:03 for over an hour). If the recording runs through the breaks,
            that&apos;s all it needs. If it was paused or cut between periods, give the others too.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {periodsPlayed.map((p) => (
            <TimeField
              key={p}
              id={`start-${p}`}
              label={`${label(p)} started at`}
              value={starts[p] ?? ""}
              onChange={(v) => setStarts((s) => ({ ...s, [p]: v }))}
              onFromVideo={playable ? () => fromVideo((v) => setStarts((s) => ({ ...s, [p]: v }))) : undefined}
            />
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Key moments</CardTitle>
          <CardDescription>
            Worked out from when the watch recorded each one. Set any that&apos;s out: pause the video where it happens and use its time, or type
            one. Moments show on the match page {LEAD_IN_SEC} seconds early, so they can be seen coming.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {worked.length === 0 ? (
            <p className="text-sm text-muted-foreground">This match has no goals, cards or strokes.</p>
          ) : (
            <ol className="divide-y rounded-md border">
              {worked.map((m) => {
                const team = doc.teams[m.team];
                const typed = times[m.seq] ?? "";
                const at = typed.trim() ? parseVideoTime(typed) : m.atSec;
                return (
                  <li key={m.seq} className="flex flex-wrap items-center gap-3 border-l-[5px] px-3 py-2.5" style={{ borderLeftColor: team.color } as CSSProperties}>
                    <MomentMarker moment={m} />
                    <span className="min-w-40 flex-1">
                      <span className="block text-sm font-semibold">{m.label}</span>
                      <span className="block text-sm text-muted-foreground">
                        {team.name}
                        {m.player !== null && ` · #${m.player}`}
                      </span>
                    </span>
                    <TimeField
                      id={`moment-${m.seq}`}
                      label="In the video"
                      hideLabel
                      value={typed}
                      placeholder={m.atSec === null ? "Not placed" : formatVideoTime(m.atSec)}
                      onChange={(v) => setTimes((t) => ({ ...t, [m.seq]: v }))}
                      onFromVideo={playable ? () => fromVideo((v) => setTimes((t) => ({ ...t, [m.seq]: v }))) : undefined}
                    />
                    <span className="flex gap-1">
                      {playable && at !== null && (
                        <Button type="button" size="icon" variant="ghost" aria-label="Play it" onClick={() => player.current?.seek(Math.max(0, at - LEAD_IN_SEC))}>
                          <Play />
                        </Button>
                      )}
                      {typed.trim() !== "" && (
                        <Button type="button" size="icon" variant="ghost" aria-label="Use the worked-out time" onClick={() => setTimes((t) => ({ ...t, [m.seq]: "" }))}>
                          <Undo2 />
                        </Button>
                      )}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </CardContent>
      </Card>

      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <Button onClick={save} disabled={pending || !url.trim() || !!urlProblem || invalid}>
          {pending ? "Saving…" : "Save video"}
        </Button>
        {video && (
          <Button variant="outline" onClick={remove} disabled={pending}>
            <Trash2 /> Remove video
          </Button>
        )}
        {invalid && <p className="self-center text-sm text-destructive">Times are minutes and seconds, like 12:34 or 1:02:03.</p>}
      </div>
    </div>
  );
}

function TimeField({
  id,
  label,
  hideLabel,
  value,
  placeholder = "0:00",
  onChange,
  onFromVideo,
}: {
  id: string;
  label: string;
  hideLabel?: boolean;
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
  onFromVideo?: () => void;
}) {
  const bad = value.trim() !== "" && parseVideoTime(value) === null;
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id} className={hideLabel ? "sr-only" : undefined}>
        {label}
      </Label>
      <div className="flex gap-1">
        <Input id={id} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} aria-invalid={bad} className="w-28 font-mono" inputMode="numeric" />
        {onFromVideo && (
          <Button type="button" variant="outline" size="icon" onClick={onFromVideo} aria-label={`${label}: use the time the video is at`} title="Use the time the video is at">
            <Clock />
          </Button>
        )}
      </div>
    </div>
  );
}
