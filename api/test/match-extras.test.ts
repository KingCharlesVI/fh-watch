import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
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
