"use client";

import { videoSource } from "@fh/shared";
import { type Ref, useEffect, useImperativeHandle, useRef } from "react";

/** What a page can do with an embedded video. */
export interface VideoControls {
  /** Plays from `sec` seconds in. */
  seek(sec: number): void;
  /** Where the video is now, in seconds, or null if the player hasn't said yet. */
  currentTime(): number | null;
}

const YOUTUBE_ORIGIN = "https://www.youtube-nocookie.com";

/** Whether this page can play the video itself (YouTube, or a video file); other sites play it on theirs. */
export function canEmbed(url: string): boolean {
  const { provider, youtubeId } = videoSource(url);
  return (provider === "youtube" && youtubeId !== null) || provider === "file";
}

/**
 * A YouTube video or a video file, played in the page. YouTube's player is driven by messages to
 * its frame (the commands its IFrame API sends), and reports where it is once it's been asked to
 * listen, so no script needs loading from YouTube.
 */
export function VideoEmbed({ url, ref }: { url: string; ref?: Ref<VideoControls> }) {
  const { provider, youtubeId } = videoSource(url);
  const frame = useRef<HTMLIFrameElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const youtubeTime = useRef<number | null>(null);

  useEffect(() => {
    if (provider !== "youtube") return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== YOUTUBE_ORIGIN || e.source !== frame.current?.contentWindow || typeof e.data !== "string") return;
      try {
        const data = JSON.parse(e.data) as { event?: string; info?: { currentTime?: number } };
        if (data.event === "infoDelivery" && typeof data.info?.currentTime === "number") youtubeTime.current = data.info.currentTime;
      } catch {
        // Not one of the player's messages.
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [provider]);

  const command = (func: string, args: unknown[] = []) => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), YOUTUBE_ORIGIN);

  useImperativeHandle(ref, () => ({
    seek(sec) {
      if (video.current) {
        video.current.currentTime = sec;
        void video.current.play().catch(() => {});
      } else {
        command("seekTo", [sec, true]);
        command("playVideo");
        youtubeTime.current = sec;
      }
    },
    currentTime() {
      return video.current ? video.current.currentTime : youtubeTime.current;
    },
  }));

  if (provider === "file") return <video ref={video} src={url} controls playsInline preload="metadata" className="aspect-video w-full rounded-lg border bg-black" />;
  if (provider !== "youtube" || !youtubeId) return null;
  return (
    <iframe
      ref={frame}
      title="Match video"
      src={`${YOUTUBE_ORIGIN}/embed/${youtubeId}?enablejsapi=1&rel=0&playsinline=1`}
      className="aspect-video w-full rounded-lg border bg-black"
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
      allowFullScreen
      // Asks the player to report where it is (infoDelivery), for "Use the video's time".
      onLoad={() => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), YOUTUBE_ORIGIN)}
    />
  );
}
