import { VIDEO_MAX_SEC, VIDEO_URL_MAX, videoUrlProblem } from "@fh/shared";
import { eq } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireActor } from "../auth.js";
import { matchVideos, matches } from "../db/schema.js";
import type { AppDeps } from "../deps.js";
import { badRequest } from "../lib/errors.js";
import { audit } from "../services/audit.js";
import { loadMatchFor } from "../services/matches.js";
import { videoDto } from "../services/video.js";

/**
 * A match's video: a link (YouTube, Veo, a video file) and where its key moments are in it,
 * so the match page can jump to each goal, card and stroke. Anyone who can edit the match can
 * set it; anyone who can see the match sees it, with the match.
 */

const IdParams = z.object({ id: z.uuid() });
const VideoSec = z.int().min(0).max(VIDEO_MAX_SEC);

const VideoBody = z.strictObject({
  url: z.string().trim().min(1).max(VIDEO_URL_MAX),
  periodStarts: z
    .array(z.strictObject({ period: z.int().min(1).max(8), atSec: VideoSec }))
    .max(8)
    .default([])
    .describe("Where in the video each period started. The first is enough when the recording runs through the breaks."),
  moments: z
    .array(z.strictObject({ seq: z.int().min(1), atSec: VideoSec }))
    .max(300)
    .default([])
    .describe("Key moments placed by hand (by event seq), over the times worked out from the period starts."),
});

const unique = <T>(items: T[], key: (t: T) => number) => new Set(items.map(key)).size === items.length;

export const matchVideoRoutes =
  (deps: AppDeps): FastifyPluginAsyncZod =>
  async (app) => {
    const { db } = deps;

    app.put(
      "/matches/:id/video",
      { schema: { tags: ["matches"], summary: "Set a match's video and where its key moments are in it.", params: IdParams, body: VideoBody } },
      async (request) => {
        const actor = requireActor(request);
        const { match } = await loadMatchFor(db, eq(matches.id, request.params.id), actor, "edit");
        const { url, periodStarts, moments } = request.body;
        const problem = videoUrlProblem(url);
        if (problem) throw badRequest("invalid_video_url", problem);
        if (!unique(periodStarts, (p) => p.period)) throw badRequest("duplicate_period", "Give each period's start once.");
        if (!unique(moments, (m) => m.seq)) throw badRequest("duplicate_moment", "Give each moment's time once.");

        const values = {
          url,
          periodStarts: [...periodStarts].sort((a, b) => a.period - b.period),
          moments: [...moments].sort((a, b) => a.seq - b.seq),
          updatedBy: actor.id,
          updatedAt: deps.now(),
        };
        const row = await db.transaction(async (tx) => {
          const [saved] = await tx
            .insert(matchVideos)
            .values({ matchId: match.id, ...values })
            .onConflictDoUpdate({ target: matchVideos.matchId, set: values })
            .returning();
          await audit(tx, actor.id, "set_video", "match", match.id, { url });
          return saved!;
        });
        return { video: videoDto(row) };
      },
    );

    app.delete(
      "/matches/:id/video",
      { schema: { tags: ["matches"], summary: "Take a match's video off it.", params: IdParams } },
      async (request, reply) => {
        const actor = requireActor(request);
        const { match } = await loadMatchFor(db, eq(matches.id, request.params.id), actor, "edit");
        await db.transaction(async (tx) => {
          const removed = await tx.delete(matchVideos).where(eq(matchVideos.matchId, match.id)).returning({ id: matchVideos.matchId });
          if (removed.length) await audit(tx, actor.id, "remove_video", "match", match.id);
        });
        return reply.code(204).send();
      },
    );
  };
