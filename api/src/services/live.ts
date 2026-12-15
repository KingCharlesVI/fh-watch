import { lt } from "drizzle-orm";
import { liveMatches } from "../db/schema.js";
import type { AppDeps } from "../deps.js";

/** A match not heard from for this long is over, as far as the dugout display is concerned. */
export const LIVE_STALE_MS = 12 * 60 * 60 * 1000;
/** Snapshots are deleted after this long: they only matter while the match is on. */
export const LIVE_RETENTION_MS = 2 * 24 * 60 * 60 * 1000;

/** Removes match snapshots older than two days. Returns how many. */
export async function purgeLiveMatches(deps: Pick<AppDeps, "db" | "now">): Promise<number> {
  const cutoff = new Date(deps.now().getTime() - LIVE_RETENTION_MS);
  const removed = await deps.db.delete(liveMatches).where(lt(liveMatches.updatedAt, cutoff)).returning({ id: liveMatches.matchId });
  return removed.length;
}
