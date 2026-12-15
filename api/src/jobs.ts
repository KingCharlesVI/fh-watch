import type { FastifyBaseLogger } from "fastify";
import type { AppDeps } from "./deps.js";
import { purgeLiveMatches } from "./services/live.js";
import { purgeExpired } from "./services/matches.js";
import { purgeAnsweredRequests } from "./services/retention.js";
import { emailUmpiringGaps } from "./services/umpiring-gaps.js";
import { deliverDue, purgeOldDeliveries } from "./services/webhooks.js";

const PURGE_EVERY_MS = 6 * 60 * 60 * 1000;
/** Often enough that gap emails go out soon after 8am; each club gets one a day at most. */
const GAPS_EVERY_MS = 60 * 60 * 1000;
/** Webhook deliveries go out within half a minute of the change. */
const WEBHOOKS_EVERY_MS = 30 * 1000;

/** Runs the background jobs on timers inside the API process. Returns a stop function. */
export function startJobs(deps: AppDeps, log: FastifyBaseLogger): () => void {
  const run = (name: string, job: () => Promise<unknown>) => async () => {
    try {
      const result = await job();
      log.debug({ job: name, result }, "Job finished");
    } catch (err) {
      log.error({ err, job: name }, "Job failed");
    }
  };

  const purge = run("purge", () => purgeExpired(deps));
  const purgeRequests = run("purge-requests", () => purgeAnsweredRequests(deps));
  const umpiringGaps = run("umpiring-gaps", () => emailUmpiringGaps(deps));
  const purgeDeliveries = run("purge-webhook-deliveries", () => purgeOldDeliveries(deps));
  const purgeLive = run("purge-live-matches", () => purgeLiveMatches(deps));
  // One run at a time: a slow receiver mustn't stack runs up.
  let delivering = false;
  const webhooks = run("webhooks", async () => {
    if (delivering) return;
    delivering = true;
    try {
      return await deliverDue(deps);
    } finally {
      delivering = false;
    }
  });

  const timers = [
    setInterval(purge, PURGE_EVERY_MS),
    setInterval(purgeRequests, PURGE_EVERY_MS),
    setInterval(umpiringGaps, GAPS_EVERY_MS),
    setInterval(purgeDeliveries, PURGE_EVERY_MS),
    setInterval(purgeLive, PURGE_EVERY_MS),
    setInterval(webhooks, WEBHOOKS_EVERY_MS),
  ];
  for (const t of timers) t.unref();
  void purge();
  void purgeRequests();
  void umpiringGaps();
  void purgeDeliveries();
  void purgeLive();
  void webhooks();

  return () => timers.forEach(clearInterval);
}
