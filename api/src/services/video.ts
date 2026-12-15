import { type MatchVideo, videoSource } from "@fh/shared";
import { eq } from "drizzle-orm";
import type { DbOrTx } from "../db/client.js";
import { matchVideos } from "../db/schema.js";

export type VideoRow = typeof matchVideos.$inferSelect;

export function videoDto(row: VideoRow): MatchVideo {
  return {
    url: row.url,
    provider: videoSource(row.url).provider,
    periodStarts: row.periodStarts,
    moments: row.moments,
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** A match's video, or null if it has none. */
export async function videoFor(db: DbOrTx, matchId: string): Promise<MatchVideo | null> {
  const [row] = await db.select().from(matchVideos).where(eq(matchVideos.matchId, matchId));
  return row ? videoDto(row) : null;
}
