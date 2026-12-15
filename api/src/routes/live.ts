import { type Actor, type LiveDisplay, type LiveFeed, type LiveSendToken, LiveState, hasRole } from "@fh/shared";
import { and, desc, eq, gt } from "drizzle-orm";
import type { FastifyRequest } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { requireActor } from "../auth.js";
import type { DbOrTx } from "../db/client.js";
import { liveDisplays, liveMatches, users } from "../db/schema.js";
import type { AppDeps } from "../deps.js";
import { randomToken, sha256, shareCode } from "../lib/crypto.js";
import { badRequest, forbidden, notFound, unauthorized } from "../lib/errors.js";
import { LIVE_STALE_MS } from "../services/live.js";

/**
 * The dugout display (see packages/shared/src/live.ts). During a match the umpire's watch sends
 * each snapshot here itself, with the send token the phone gave it (`X-Live-Token`), so the phone
 * app needn't be open; a screen by the pitch opens the umpire's display address and polls it. The address stays the same from match to match, so it can be bookmarked on the
 * screen once, and shows whichever match the umpire last sent.
 */

/** 8 characters from the share-code alphabet: easy to type on a tablet, too many to guess. */
const CODE_LENGTH = 8;
const CODE = new RegExp(`^[2-9A-HJ-NP-Z]{${CODE_LENGTH}}$`, "i");

const IdParams = z.object({ id: z.uuid() });

async function freshCode(db: DbOrTx): Promise<string> {
  for (;;) {
    const code = shareCode(CODE_LENGTH);
    const [taken] = await db.select({ userId: liveDisplays.userId }).from(liveDisplays).where(eq(liveDisplays.code, code));
    if (!taken) return code;
  }
}

/** The header the watch sends its token in: not Authorization, which carries sessions. */
export const LIVE_TOKEN_HEADER = "x-live-token";

export const liveRoutes =
  (deps: AppDeps): FastifyPluginAsyncZod =>
  async (app) => {
    const { db, config } = deps;
    const display = (code: string): LiveDisplay => ({ code, url: `${config.webUrl}/live/${code}` });

    /** The umpire sending: by their session (the phone, or tests) or by a watch's send token. */
    async function sender(request: FastifyRequest): Promise<Actor> {
      const token = request.headers[LIVE_TOKEN_HEADER];
      if (typeof token !== "string" || !token) return requireActor(request);
      const [owner] = await db
        .select({ id: users.id, roles: users.roles, clubId: users.clubId })
        .from(liveDisplays)
        .innerJoin(users, eq(users.id, liveDisplays.userId))
        .where(eq(liveDisplays.sendTokenHash, sha256(token)));
      if (!owner) throw unauthorized("This watch's token has been replaced. Turn the dugout display on again on your phone.");
      return owner;
    }

    app.get(
      "/me/live-display",
      { schema: { tags: ["live"], summary: "The address of your dugout display, made the first time." } },
      async (request) => {
        const actor = requireActor(request);
        const [existing] = await db.select().from(liveDisplays).where(eq(liveDisplays.userId, actor.id));
        if (existing) return display(existing.code);
        const [created] = await db
          .insert(liveDisplays)
          .values({ userId: actor.id, code: await freshCode(db) })
          .onConflictDoNothing()
          .returning();
        // Two requests at once: the other one made it.
        const code = created?.code ?? (await db.select().from(liveDisplays).where(eq(liveDisplays.userId, actor.id)))[0]!.code;
        return display(code);
      },
    );

    app.post(
      "/me/live-display/reset",
      { schema: { tags: ["live"], summary: "Replace your dugout display's address, so the old one stops showing your matches." } },
      async (request) => {
        const actor = requireActor(request);
        const code = await freshCode(db);
        await db
          .insert(liveDisplays)
          .values({ userId: actor.id, code })
          .onConflictDoUpdate({ target: liveDisplays.userId, set: { code, createdAt: deps.now() } });
        return display(code);
      },
    );

    app.post(
      "/me/live-display/token",
      {
        schema: {
          tags: ["live"],
          summary: "A new token for your watch to send its match to your dugout display with. Any earlier one stops working.",
        },
      },
      async (request): Promise<LiveSendToken> => {
        const actor = requireActor(request);
        if (!hasRole(actor, "umpire")) throw forbidden();
        const token = randomToken();
        const sendTokenHash = sha256(token);
        await db
          .insert(liveDisplays)
          .values({ userId: actor.id, code: await freshCode(db), sendTokenHash })
          .onConflictDoUpdate({ target: liveDisplays.userId, set: { sendTokenHash } });
        return { token };
      },
    );

    app.put(
      "/live/matches/:id",
      {
        schema: {
          tags: ["live"],
          summary: "The latest snapshot of a match you're umpiring, from your watch, for your dugout display.",
          params: IdParams,
          body: LiveState,
        },
      },
      async (request, reply) => {
        const actor = await sender(request);
        if (!hasRole(actor, "umpire")) throw forbidden();
        const state = request.body;
        if (state.matchId !== request.params.id) throw badRequest("id_mismatch", "The snapshot's matchId must match the URL.");
        const now = deps.now();
        // Only the umpire who started sending a match may send it.
        const [saved] = await db
          .insert(liveMatches)
          .values({ matchId: state.matchId, userId: actor.id, state, updatedAt: now })
          .onConflictDoUpdate({ target: liveMatches.matchId, set: { state, updatedAt: now }, setWhere: eq(liveMatches.userId, actor.id) })
          .returning({ id: liveMatches.matchId });
        if (!saved) throw forbidden("Another umpire is sending this match.");
        return reply.code(204).send();
      },
    );

    app.delete(
      "/live/matches/:id",
      { schema: { tags: ["live"], summary: "Stop showing a match on your dugout display.", params: IdParams } },
      async (request, reply) => {
        const actor = await sender(request);
        await db.delete(liveMatches).where(and(eq(liveMatches.matchId, request.params.id), eq(liveMatches.userId, actor.id)));
        return reply.code(204).send();
      },
    );

    app.get(
      "/live/:code",
      {
        schema: {
          tags: ["live"],
          summary: "What a dugout display shows: its umpire's match in play, if any. Public, for the display.",
          params: z.object({ code: z.string().regex(CODE) }),
        },
      },
      async (request): Promise<LiveFeed> => {
        const [owner] = await db.select().from(liveDisplays).where(eq(liveDisplays.code, request.params.code.toUpperCase()));
        if (!owner) throw notFound("There's no display at this address. Check it on your phone.");
        const now = deps.now();
        const [latest] = await db
          .select()
          .from(liveMatches)
          .where(and(eq(liveMatches.userId, owner.userId), gt(liveMatches.updatedAt, new Date(now.getTime() - LIVE_STALE_MS))))
          .orderBy(desc(liveMatches.updatedAt))
          .limit(1);
        return { serverTime: now.toISOString(), state: latest?.state ?? null, updatedAt: latest?.updatedAt.toISOString() ?? null };
      },
    );
  };
