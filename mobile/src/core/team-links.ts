import type { MatchDocument, TeamSide, TeamWithClub } from "@fh/shared";

/**
 * Linking a match's teams to the club directory by themselves, so the umpire doesn't have to.
 * Team names on the watch are typed freely ("Hawks M1"), and the directory's are a club and a
 * team ("Oxford Hawks", "Men's 1s"), so names are compared by their parts: the club's words, and
 * which side it is (men's or women's, and the number). A team is linked only when exactly one
 * in the directory fits; when none or several do, the umpire is asked to pick. Names the umpire
 * has linked before are remembered, and linked again straight away, even offline.
 */

export interface TeamParts {
  /** The club's words: "oxford", "hawks". */
  club: string[];
  /** "m" for men's, "w" for women's (and ladies'), or null if the name doesn't say. */
  gender: "m" | "w" | null;
  /** The team's number: 1 for the 1s, or null. */
  number: number | null;
}

/** Words that don't tell clubs apart. */
const NOISE = new Set(["hc", "hockey", "club", "the", "team", "xi", "and", "fc"]);
const MEN = new Set(["m", "men", "mens", "gents", "boys"]);
const WOMEN = new Set(["w", "l", "women", "womens", "ladies", "ladys", "girls"]);

/** "Oxford Hawks Men's 1s" → club [oxford, hawks], m, 1. */
export function teamParts(name: string): TeamParts {
  const words = name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’.]/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  const parts: TeamParts = { club: [], gender: null, number: null };
  for (const w of words) {
    // "m1", "l2s", "1s", "1st", "2nd", "3rds", "4th", "1".
    const side = /^(m|w|l)?(\d{1,2})(s|st|sts|nd|nds|rd|rds|th|ths)?$/.exec(w);
    if (side) {
      if (side[1]) parts.gender = side[1] === "m" ? "m" : "w";
      parts.number = Number(side[2]);
    } else if (MEN.has(w)) parts.gender = "m";
    else if (WOMEN.has(w)) parts.gender = "w";
    else if (!NOISE.has(w)) parts.club.push(w);
  }
  return parts;
}

/** One key per team however it's written: "Hawks M1" and "hawks men's 1st xi" share one. */
export const teamKey = (name: string): string => {
  const p = teamParts(name);
  return [...p.club, `${p.gender ?? ""}${p.number ?? ""}`].filter(Boolean).join(" ");
};

/** Directory teams are named as the website names them: "Oxford Hawks Men's 1s". */
export const directoryLabel = (t: TeamWithClub) => `${t.club.name} ${t.name}`;

/**
 * Whether a directory team fits a typed name: every club word typed starts a word of the club's
 * name ("Oxf Hawks" fits Oxford Hawks), and the side matches where both say (a club's "1s" fits
 * "M1"). A name with no side fits only if the club has just that one team, decided by the caller.
 */
export function fits(typed: TeamParts, team: TeamParts): boolean {
  if (typed.club.length === 0) return false;
  if (!typed.club.every((w) => team.club.some((c) => c === w || (w.length >= 3 && c.startsWith(w))))) return false;
  if (typed.number !== null && team.number !== null && typed.number !== team.number) return false;
  if (typed.number !== null && team.number === null) return false;
  if (typed.gender !== null && team.gender !== null && typed.gender !== team.gender) return false;
  return true;
}

export interface Candidate {
  id: string;
  label: string;
}

/** How linking one side went, kept on the match so the umpire can see it and isn't asked twice. */
export type TeamCheck =
  /** `picked`: the umpire chose it from the candidates. */
  | { name: string; status: "linked"; via: "remembered" | "directory" | "picked"; teamId: string; label: string }
  /** Several teams fit: the umpire picks. */
  | { name: string; status: "unsure"; candidates: Candidate[] }
  /** Nothing in the directory fits. */
  | { name: string; status: "not_found" };

/** Teams linked by hand before: a team key (see teamKey) to its directory team. */
export type RememberedLinks = Record<string, Candidate>;

export interface LinkSources {
  remembered: RememberedLinks;
  /** The directory's search (GET /teams?q=). Throws when offline. */
  search(q: string): Promise<TeamWithClub[]>;
}

const MAX_CANDIDATES = 5;

/**
 * Finds the directory team for a typed name: one linked before under the same key, else the one
 * team the directory search turns up that fits. Throws if the search can't be done (offline), so
 * the caller can try again later rather than mark it not found.
 */
export async function findTeam(name: string, sources: LinkSources): Promise<TeamCheck> {
  const known = sources.remembered[teamKey(name)];
  if (known) return { name, status: "linked", via: "remembered", teamId: known.id, label: known.label };

  const typed = teamParts(name);
  if (typed.club.length === 0) return { name, status: "not_found" };
  const results = await sources.search(typed.club.slice(0, 5).join(" "));
  const fitting = results.filter((t) => fits(typed, teamParts(directoryLabel(t))));
  // With no side in the name ("Reading"), only a club with one team is certain.
  const sure = typed.number === null && typed.gender === null ? (fitting.length === 1 && results.length === 1 ? fitting : []) : fitting;
  if (sure.length === 1) return { name, status: "linked", via: "directory", teamId: sure[0]!.id, label: directoryLabel(sure[0]!) };
  const offered = (fitting.length ? fitting : results).slice(0, MAX_CANDIDATES).map((t) => ({ id: t.id, label: directoryLabel(t) }));
  return offered.length ? { name, status: "unsure", candidates: offered } : { name, status: "not_found" };
}

export type TeamChecks = Partial<Record<TeamSide, TeamCheck>>;

/**
 * Links the unlinked teams of a match it can. Returns the document with any links made (the
 * names stay as typed), and how each side went. A side already checked under the same name
 * isn't looked up again, so a match the umpire has seen isn't asked about twice; one renamed
 * since is. Throws when offline before anything is found, so it's tried again later.
 */
export async function autoLinkTeams(doc: MatchDocument, previous: TeamChecks | undefined, sources: LinkSources): Promise<{ document: MatchDocument; checks: TeamChecks; changed: boolean }> {
  const checks: TeamChecks = { ...previous };
  let document = doc;
  let changed = false;
  for (const side of ["home", "away"] as const) {
    const team = document.teams[side];
    if (team.teamId !== null) continue;
    // Checked before under this name: asked about already, or linked and since unlinked by the umpire.
    if (checks[side]?.name === team.name) continue;
    const check = await findTeam(team.name, sources);
    checks[side] = check;
    changed = true;
    // The other side mustn't be linked to the same team.
    const other = document.teams[side === "home" ? "away" : "home"].teamId;
    if (check.status === "linked" && check.teamId !== other) {
      document = { ...document, teams: { ...document.teams, [side]: { ...team, teamId: check.teamId } } };
    } else if (check.status === "linked") {
      checks[side] = { name: team.name, status: "unsure", candidates: [{ id: check.teamId, label: check.label }] };
    }
  }
  return { document, checks, changed };
}

/** Remembers a link the umpire made by hand, so the same name links itself next time. At most 500. */
export function remember(links: RememberedLinks, name: string, team: Candidate): RememberedLinks {
  const key = teamKey(name);
  if (!key) return links;
  const next = { ...links };
  delete next[key];
  next[key] = team;
  const keys = Object.keys(next);
  for (const k of keys.slice(0, Math.max(0, keys.length - 500))) delete next[k];
  return next;
}
