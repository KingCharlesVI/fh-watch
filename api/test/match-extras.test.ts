import type { LiveState } from "@fh/shared";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { purgeLiveMatches } from "../src/services/live.js";
import { matchDoc, setupTestApp } from "./helpers.js";

const t = await setupTestApp();

const req = (method: string, url: string, headers: Record<string, string> = {}, payload?: object) =>
  t.app.inject({ method: method as "GET", url, headers, ...(payload ? { payload } : {}) });

/** A match uploaded by `umpire`, published if asked. */
async function upload(umpire: { headers: Record<string, string> }, publish = false) {
  const doc = matchDoc();
  const res = await req("PUT", `/v1/matches/${doc.id}`, umpire.headers, { source: "watch", document: doc });
  expect(res.statusCode).toBe(201);
  if (publish) await req("POST", `/v1/matches/${doc.id}/publish`, umpire.headers);
  return doc.id;
}

describe("a match's video", () => {
  const video = { url: "https://youtu.be/dQw4w9WgXcQ", periodStarts: [{ period: 1, atSec: 95 }], moments: [{ seq: 2, atSec: 700 }] };

  it("is set by an umpire of the match, and shown with the match", async () => {
    const sam = await t.createUser();
    const id = await upload(sam, true);
    const res = await req("PUT", `/v1/matches/${id}/video`, sam.headers, video);
    expect(res.statusCode).toBe(200);
    expect(res.json().video).toMatchObject({ ...video, provider: "youtube" });

    const full = (await req("GET", `/v1/matches/${id}`)).json();
    expect(full.video).toMatchObject({ url: video.url, periodStarts: video.periodStarts, moments: video.moments });
    // Not a new revision: what happened in the match hasn't changed.
    expect(full.match.currentRevision).toBe(1);

    expect((await req("DELETE", `/v1/matches/${id}/video`, sam.headers)).statusCode).toBe(204);
    expect((await req("GET", `/v1/matches/${id}`)).json().video).toBeNull();
  });

  it("can't be set by someone who can't edit the match, nor seen on a draft", async () => {
    const sam = await t.createUser();
    const other = await t.createUser();
    const id = await upload(sam);
    expect((await req("PUT", `/v1/matches/${id}/video`, other.headers, video)).statusCode).toBe(404);
    expect((await req("PUT", `/v1/matches/${id}/video`, {}, video)).statusCode).toBe(401);
    await req("POST", `/v1/matches/${id}/publish`, sam.headers);
    expect((await req("PUT", `/v1/matches/${id}/video`, other.headers, video)).statusCode).toBe(403);
  });

  it("needs an https link to a video, and each period and moment once", async () => {
    const sam = await t.createUser();
    const id = await upload(sam);
    const put = (body: object) => req("PUT", `/v1/matches/${id}/video`, sam.headers, { ...video, ...body });
    expect((await put({ url: "http://youtu.be/dQw4w9WgXcQ" })).json().type).toBe("/problems/invalid_video_url");
    expect((await put({ url: "javascript:alert(1)" })).statusCode).toBe(400);
    expect((await put({ periodStarts: [{ period: 1, atSec: 1 }, { period: 1, atSec: 2 }] })).json().type).toBe("/problems/duplicate_period");
    expect((await put({ moments: [{ seq: 2, atSec: 1 }, { seq: 2, atSec: 2 }] })).json().type).toBe("/problems/duplicate_moment");
    expect((await put({ url: "https://app.veo.co/matches/hawks-reading/" })).json().video.provider).toBe("veo");
  });
});

describe("an umpire's review of a match", () => {
  it("is private to that umpire, even from their colleague and admins", async () => {
    const sam = await t.createUser();
    const alex = await t.createUser();
    const admin = await t.createUser({ roles: ["admin"] });
    const id = await upload(sam, true);
    await req("PUT", `/v1/matches/${id}/umpires/2`, sam.headers, { userId: alex.user.id });

    expect((await req("GET", `/v1/matches/${id}/review`, sam.headers)).json()).toEqual({ review: null });
    const saved = await req("PUT", `/v1/matches/${id}/review`, sam.headers, { rating: 4, notes: "  Missed a foot in Q3; talk about positioning at PCs.  " });
    expect(saved.json().review).toMatchObject({ matchId: id, rating: 4, notes: "Missed a foot in Q3; talk about positioning at PCs." });

    // Alex keeps their own; Sam's isn't theirs to see.
    expect((await req("GET", `/v1/matches/${id}/review`, alex.headers)).json()).toEqual({ review: null });
    await req("PUT", `/v1/matches/${id}/review`, alex.headers, { rating: 5, notes: "" });
    expect((await req("GET", `/v1/matches/${id}/review`, sam.headers)).json().review.rating).toBe(4);
    expect((await req("GET", `/v1/matches/${id}/review`, admin.headers)).statusCode).toBe(403);
    // Not in the match, its exports or anything public.
    expect((await req("GET", `/v1/matches/${id}/export.json`)).body).not.toContain("positioning");
  });

  it("is removed when emptied, and refuses a rating out of 5", async () => {
    const sam = await t.createUser();
    const id = await upload(sam);
    await req("PUT", `/v1/matches/${id}/review`, sam.headers, { rating: 3, notes: "ok" });
    expect((await req("PUT", `/v1/matches/${id}/review`, sam.headers, { rating: 6, notes: "" })).statusCode).toBe(400);
    expect((await req("PUT", `/v1/matches/${id}/review`, sam.headers, { rating: null, notes: "   " })).json()).toEqual({ review: null });
    expect((await req("GET", `/v1/matches/${id}/review`, sam.headers)).json()).toEqual({ review: null });
  });
});

describe("the dugout display", () => {
  const snapshot = (matchId: string, over: Partial<LiveState> = {}): LiveState => ({
    matchId,
    at: "2026-09-19T12:00:00.000Z",
    phase: "playing",
    period: 1,
    periods: 4,
    periodLengthMs: 900_000,
    running: true,
    periodElapsedMs: 120_000,
    breakRemainingMs: null,
    teams: { home: { name: "Hawks M1", color: "#1D4ED8" }, away: { name: "Reading M1", color: "#DC2626" } },
    score: { home: 1, away: 0 },
    suspensions: [{ team: "away", player: 4, color: "green", remainingMs: 90_000, totalMs: 120_000 }],
    goals: [{ team: "home", player: 9, period: 1, clockMs: 60_000 }],
    shootout: null,
    venue: "Banbury Road",
    competition: null,
    ...over,
  });

  it("shows the umpire's latest match at an address that stays the same", async () => {
    const sam = await t.createUser();
    const display = (await req("GET", "/v1/me/live-display", sam.headers)).json();
    expect(display.url).toBe(`https://hockey.test/live/${display.code}`);
    expect(display.code).toMatch(/^[2-9A-HJ-NP-Z]{8}$/);
    expect((await req("GET", "/v1/me/live-display", sam.headers)).json()).toEqual(display);

    const feed = () => req("GET", `/v1/live/${display.code.toLowerCase()}`);
    expect((await feed()).json()).toEqual({ serverTime: "2026-09-19T12:00:00.000Z", state: null, updatedAt: null });

    const id = randomUUID();
    expect((await req("PUT", `/v1/live/matches/${id}`, sam.headers, snapshot(id))).statusCode).toBe(204);
    expect((await feed()).json().state).toEqual(snapshot(id));
    t.advance(5_000);
    await req("PUT", `/v1/live/matches/${id}`, sam.headers, snapshot(id, { running: false, score: { home: 2, away: 0 } }));
    expect((await feed()).json()).toMatchObject({ state: { running: false, score: { home: 2, away: 0 } }, updatedAt: "2026-09-19T12:00:05.000Z" });

    // The next match takes over the display.
    const next = randomUUID();
    t.advance(60_000);
    await req("PUT", `/v1/live/matches/${next}`, sam.headers, snapshot(next));
    expect((await feed()).json().state.matchId).toBe(next);

    // Stopped, or long over: nothing to show.
    await req("DELETE", `/v1/live/matches/${next}`, sam.headers);
    expect((await feed()).json().state.matchId).toBe(id);
    t.advance(13 * 60 * 60 * 1000);
    expect((await feed()).json().state).toBeNull();
  });

  it("is only sent by the umpire who started it, and must name the match it's for", async () => {
    const sam = await t.createUser();
    const alex = await t.createUser();
    const id = randomUUID();
    await req("PUT", `/v1/live/matches/${id}`, sam.headers, snapshot(id));
    expect((await req("PUT", `/v1/live/matches/${id}`, alex.headers, snapshot(id))).statusCode).toBe(403);
    expect((await req("PUT", `/v1/live/matches/${randomUUID()}`, sam.headers, snapshot(id))).json().type).toBe("/problems/id_mismatch");
    expect((await req("PUT", `/v1/live/matches/${id}`, sam.headers, { ...snapshot(id), extra: true })).statusCode).toBe(400);
    expect((await req("PUT", `/v1/live/matches/${id}`, {}, snapshot(id))).statusCode).toBe(401);
  });

  it("is sent by the watch with its send token, which a new one replaces", async () => {
    const sam = await t.createUser();
    const id = randomUUID();
    const first = (await req("POST", "/v1/me/live-display/token", sam.headers)).json().token as string;
    expect(first.length).toBeGreaterThan(30);
    expect((await req("PUT", `/v1/live/matches/${id}`, { "x-live-token": first }, snapshot(id))).statusCode).toBe(204);
    const display = (await req("GET", "/v1/me/live-display", sam.headers)).json();
    expect((await req("GET", `/v1/live/${display.code}`)).json().state.matchId).toBe(id);

    // A new token (another phone setting up its watch) stops the old one; resetting the address doesn't.
    const second = (await req("POST", "/v1/me/live-display/token", sam.headers)).json().token as string;
    const put = (token: string) => req("PUT", `/v1/live/matches/${id}`, { "x-live-token": token }, snapshot(id));
    expect((await put(first)).statusCode).toBe(401);
    await req("POST", "/v1/me/live-display/reset", sam.headers);
    expect((await put(second)).statusCode).toBe(204);
    expect((await put("made-up")).statusCode).toBe(401);
    // The token sends nothing else, and only the token's umpire's matches.
    expect((await req("GET", "/v1/me", { "x-live-token": second })).statusCode).toBe(401);
    const alex = await t.createUser();
    const alexToken = (await req("POST", "/v1/me/live-display/token", alex.headers)).json().token as string;
    expect((await put(alexToken)).statusCode).toBe(403);
  });

  it("gets a new address on reset, and the old one stops working", async () => {
    const sam = await t.createUser();
    const old = (await req("GET", "/v1/me/live-display", sam.headers)).json();
    const fresh = (await req("POST", "/v1/me/live-display/reset", sam.headers)).json();
    expect(fresh.code).not.toBe(old.code);
    expect((await req("GET", `/v1/live/${old.code}`)).statusCode).toBe(404);
    expect((await req("GET", `/v1/live/${fresh.code}`)).statusCode).toBe(200);
    expect((await req("GET", "/v1/live/not-a-code")).statusCode).toBe(400);
  });

  it("forgets snapshots after two days", async () => {
    const sam = await t.createUser();
    const id = randomUUID();
    await req("PUT", `/v1/live/matches/${id}`, sam.headers, snapshot(id));
    t.advance(47 * 60 * 60 * 1000);
    expect(await purgeLiveMatches(t.deps)).toBe(0);
    t.advance(2 * 60 * 60 * 1000);
    expect(await purgeLiveMatches(t.deps)).toBe(1);
  });
});
