import { describe, expect, it } from "vitest";
import { formatVideoTime, parseVideoTime, videoLinkAt, videoMoments, videoSource, videoUrlProblem } from "../src/video.js";
import { leagueMatch } from "./fixtures.js";

describe("videoMoments", () => {
  it("lists goals, cards and missed strokes in match order, timed from the wall clock", () => {
    // Q1 started 100 s into the video; Q2 started 17:34 later on the wall clock (breaks count in a recording).
    const moments = videoMoments(leagueMatch(), { periodStarts: [{ period: 1, atSec: 100 }], moments: [] });
    expect(moments.map((m) => [m.seq, m.kind, m.atSec, m.exact])).toEqual([
      [2, "goal", 512, false],
      [3, "card", 631, false],
      [5, "goal", 705, false],
      // The scored stroke (13) is there as its goal; the voided goal (11) isn't there at all.
      [14, "goal", 100 + 1054 + 500, false],
      [15, "card", 100 + 1054 + 600, false],
      [19, "card", 100 + 2300 + 200, false],
    ]);
    expect(moments[1]).toMatchObject({ team: "away", player: 4, label: "Yellow card (5 min)", cardColor: "yellow" });
  });

  it("measures from the latest period start known, and takes times set by hand", () => {
    const moments = videoMoments(leagueMatch(), {
      periodStarts: [
        { period: 1, atSec: 100 },
        { period: 3, atSec: 3000 },
      ],
      moments: [{ seq: 14, atSec: 1700 }],
    });
    expect(moments.find((m) => m.seq === 14)).toMatchObject({ atSec: 1700, exact: true });
    expect(moments.find((m) => m.seq === 19)?.atSec).toBe(3200);
  });

  it("places a missed stroke, and nothing at all without a period start", () => {
    const doc = leagueMatch();
    const stroke = doc.events.find((e) => e.seq === 13)!;
    if (stroke.type === "penalty_stroke") stroke.scored = false;
    doc.events = doc.events.filter((e) => e.seq !== 14);
    expect(videoMoments(doc, null).map((m) => [m.seq, m.kind, m.atSec])).toContainEqual([13, "penalty_stroke", null]);
  });

  it("without wall times, uses the match clock in periods whose start is known", () => {
    const doc = leagueMatch();
    for (const e of doc.events) delete e.wallTime;
    const moments = videoMoments(doc, { periodStarts: [{ period: 1, atSec: 100 }], moments: [] });
    expect(moments.find((m) => m.seq === 2)?.atSec).toBe(512);
    expect(moments.find((m) => m.seq === 14)?.atSec).toBeNull();
  });
});

describe("video links", () => {
  it("knows YouTube, Veo and video files", () => {
    expect(videoSource("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=x")).toEqual({ provider: "youtube", youtubeId: "dQw4w9WgXcQ" });
    expect(videoSource("https://youtu.be/dQw4w9WgXcQ?si=abc")).toEqual({ provider: "youtube", youtubeId: "dQw4w9WgXcQ" });
    expect(videoSource("https://youtube.com/live/dQw4w9WgXcQ")).toEqual({ provider: "youtube", youtubeId: "dQw4w9WgXcQ" });
    expect(videoSource("https://app.veo.co/matches/20261219-hawks/").provider).toBe("veo");
    expect(videoSource("https://example.com/match.MP4").provider).toBe("file");
    expect(videoSource("https://example.com/watch").provider).toBe("other");
  });

  it("opens at a moment where the site allows", () => {
    expect(videoLinkAt("https://youtu.be/dQw4w9WgXcQ", 75.6)).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=75s");
    expect(videoLinkAt("https://example.com/m.mp4#t=3", 90)).toBe("https://example.com/m.mp4#t=90");
    expect(videoLinkAt("https://app.veo.co/matches/x/", 90)).toBe("https://app.veo.co/matches/x/");
  });

  it("refuses links that aren't https or don't name a video", () => {
    expect(videoUrlProblem("https://app.veo.co/matches/x/")).toBeNull();
    expect(videoUrlProblem("http://example.com/m.mp4")).toMatch(/https/);
    expect(videoUrlProblem("javascript:alert(1)")).toMatch(/https/);
    expect(videoUrlProblem("not a link")).toMatch(/web address/);
    expect(videoUrlProblem("https://www.youtube.com/feed/library")).toMatch(/doesn't name a video/);
  });
});

describe("video times", () => {
  it("formats and reads them back", () => {
    expect(formatVideoTime(75)).toBe("1:15");
    expect(formatVideoTime(3723)).toBe("1:02:03");
    expect(parseVideoTime("1:15")).toBe(75);
    expect(parseVideoTime(" 1:02:03 ")).toBe(3723);
    expect(parseVideoTime("75")).toBe(75);
    expect(parseVideoTime("1h2m3s")).toBe(3723);
    expect(parseVideoTime("4m")).toBe(240);
    expect(parseVideoTime("1:75")).toBeNull();
    expect(parseVideoTime("soon")).toBeNull();
    expect(parseVideoTime("")).toBeNull();
    expect(parseVideoTime("99:00:00")).toBeNull();
  });
});
