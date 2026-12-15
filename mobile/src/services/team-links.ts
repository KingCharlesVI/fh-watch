import Storage from "expo-sqlite/kv-store";
import { ApiError, NetworkError } from "@/core/api";
import { type Candidate, type RememberedLinks, autoLinkTeams, remember } from "@/core/team-links";
import { ONLINE } from "@/config";
import { api, sync } from "./index";

/** Names the umpire has linked by hand, so they link themselves next time (see core/team-links.ts). */
const KEY = "rememberedTeamLinks";

async function readRemembered(): Promise<RememberedLinks> {
  try {
    const saved = await Storage.getItem(KEY);
    return saved ? (JSON.parse(saved) as RememberedLinks) : {};
  } catch {
    return {};
  }
}

/** Remembers a team the umpire picked for a typed name. */
export async function rememberTeamLink(typedName: string, team: Candidate) {
  await Storage.setItem(KEY, JSON.stringify(remember(await readRemembered(), typedName, team))).catch(() => {});
}

let running: Promise<void> | null = null;

/**
 * Links the teams of drafts on the phone (from the watch, or uploaded but not yet published) to the
 * club directory where it's certain, and notes where it isn't, for the umpire to pick. Offline or
 * signed out, the directory can't be searched: those wait for next time, after any links
 * remembered on the phone.
 */
export function autoLinkDrafts(): Promise<void> {
  if (!ONLINE) return Promise.resolve();
  running ??= (async () => {
    try {
      const remembered = await readRemembered();
      // Signed out, a search would be refused, and the client takes a refusal as the session ending.
      let searchable = await api.hasSession();
      const search = async (q: string) => {
        if (!searchable) throw new NetworkError("offline");
        try {
          return (await api.searchTeams(q)).items;
        } catch (err) {
          if (err instanceof NetworkError || (err instanceof ApiError && err.status === 401)) searchable = false;
          throw err;
        }
      };
      for (const row of await sync.list()) {
        const doc = row.document;
        if (!doc || row.server?.status === "published" || row.conflict) continue;
        if (doc.teams.home.teamId !== null && doc.teams.away.teamId !== null) continue;
        try {
          const res = await autoLinkTeams(doc, row.teamChecks, { remembered, search });
          if (res.changed) await sync.setTeamChecks(row.id, res.checks, res.document);
        } catch {
          // Couldn't search: this match is tried again next time.
        }
      }
    } finally {
      running = null;
    }
  })();
  return running;
}
