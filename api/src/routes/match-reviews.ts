import type { MatchReview } from "@fh/shared";
import { and, eq } from "drizzle-orm";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { type AuthUser, requireActor } from "../auth.js";
import { matchReviews, matches } from "../db/schema.js";
import type { AppDeps } from "../deps.js";
import { forbidden } from "../lib/errors.js";
import { type UmpireRow, loadMatchFor } from "../services/matches.js";

/**
 * An umpire's own notes on a match they umpired, and a rating out of 5 for how it went. Private
 * to that umpire: not their colleague, the clubs or an admin. Never in the match document, which
 * goes out in exports and webhooks.
 */

export const REVIEW_NOTES_MAX = 10_000;

const IdParams = z.object({ id: z.uuid() });

const ReviewBody = z.strictObject({
  rating: z.int().min(1).max(5).nullable(),
  notes: z.string().max(REVIEW_NOTES_MAX),
});

type ReviewRow = typeof matchReviews.$inferSelect;

const reviewDto = (r: ReviewRow): MatchReview => ({ matchId: r.matchId, rating: r.rating, notes: r.notes, updatedAt: r.updatedAt.toISOString() });

/** Only a registered umpire of the match has a review of it. */
function requireUmpire(actor: AuthUser, umpires: UmpireRow[]) {
  if (!umpires.some((u) => u.userId === actor.id)) throw forbidden("Only the match's umpires keep reviews of it.");
}

export const matchReviewRoutes =
  (deps: AppDeps): FastifyPluginAsyncZod =>
  async (app) => {
    const { db } = deps;

    async function load(id: string, actor: AuthUser) {
      const { match, umpires } = await loadMatchFor(db, eq(matches.id, id), actor, "view");
      requireUmpire(actor, umpires);
      return match;
    }

    app.get(
      "/matches/:id/review",
      { schema: { tags: ["matches"], summary: "Your own review of a match you umpired: only you see it.", params: IdParams } },
      async (request) => {
        const actor = requireActor(request);
        const match = await load(request.params.id, actor);
        const [row] = await db
          .select()
          .from(matchReviews)
          .where(and(eq(matchReviews.matchId, match.id), eq(matchReviews.userId, actor.id)));
        return { review: row ? reviewDto(row) : null };
      },
    );

    app.put(
      "/matches/:id/review",
      {
        schema: {
          tags: ["matches"],
          summary: "Save your review of a match you umpired. One with no rating and no notes is removed.",
          params: IdParams,
          body: ReviewBody,
        },
      },
      async (request) => {
        const actor = requireActor(request);
        const match = await load(request.params.id, actor);
        const notes = request.body.notes.trim();
        const { rating } = request.body;
        const mine = and(eq(matchReviews.matchId, match.id), eq(matchReviews.userId, actor.id));
        if (rating === null && !notes) {
          await db.delete(matchReviews).where(mine);
          return { review: null };
        }
        const values = { rating, notes, updatedAt: deps.now() };
        const [row] = await db
          .insert(matchReviews)
          .values({ matchId: match.id, userId: actor.id, ...values })
          .onConflictDoUpdate({ target: [matchReviews.matchId, matchReviews.userId], set: values })
          .returning();
        return { review: reviewDto(row!) };
      },
    );
  };
