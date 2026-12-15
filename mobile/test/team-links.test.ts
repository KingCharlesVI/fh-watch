import type { TeamWithClub } from "@fh/shared";
import { describe, expect, it } from "vitest";
import { type LinkSources, autoLinkTeams, findTeam, remember, teamKey, teamParts } from "../src/core/team-links";
import { matchDoc } from "./helpers";

const team = (id: string, club: string, name: string): TeamWithClub =>
  ({ id, clubId: `c-${club}`, name, slug: name.toLowerCase(), club: { id: `c-${club}`, name: club, slug: club.toLowerCase() } }) as unknown as TeamWithClub;

const DIRECTORY = [
  team("hawks-m1", "Oxford Hawks", "Men's 1s"),
  team("hawks-m2", "Oxford Hawks", "Men's 2s"),
  team("hawks-l1", "Oxford Hawks", "Ladies 1s"),
  team("reading-1", "Reading", "1s"),
  team("bath-m1", "Bath Buccaneers", "M1"),
  team("bath-m1b", "Bath", "M1"),
  team("solo", "Witney", "Men's 1s"),
];

/** The website's search: every word somewhere in "club team", any capitals. */
const search = async (q: string) => {
  const words = q.toLowerCase().split(/\s+/);
  return DIRECTORY.filter((t) => words.every((w) => `${t.club.name} ${t.name}`.toLowerCase().includes(w)));
};
const sources = (remembered = {}): LinkSources => ({ remembered, search });

describe("teamParts", () => {
  it("reads the club and the side however it's written", () => {
    expect(teamParts("Oxford Hawks Men's 1s")).toEqual({ club: ["oxford", "hawks"], gender: "m", number: 1 });
    expect(teamParts("Hawks M1")).toEqual({ club: ["hawks"], gender: "m", number: 1 });
    expect(teamParts("Hawks Ladies 2nd XI")).toEqual({ club: ["hawks"], gender: "w", number: 2 });
    expect(teamParts("Reading HC L3s")).toEqual({ club: ["reading"], gender: "w", number: 3 });
    expect(teamParts("Reading")).toEqual({ club: ["reading"], gender: null, number: null });
    expect(teamKey("hawks men's 1st xi")).toBe(teamKey("Hawks M1"));
  });
});

describe("findTeam", () => {
  it("links the one team that fits", async () => {
    expect(await findTeam("Hawks M1", sources())).toMatchObject({ status: "linked", via: "directory", teamId: "hawks-m1", label: "Oxford Hawks Men's 1s" });
    expect(await findTeam("Oxf Hawks L1", sources())).toMatchObject({ status: "linked", teamId: "hawks-l1" });
    // A club whose team doesn't say men's.
    expect(await findTeam("Reading M1", sources())).toMatchObject({ status: "linked", teamId: "reading-1" });
  });

  it("asks when several fit, or when the name doesn't say which team", async () => {
    expect(await findTeam("Bath M1", sources())).toEqual({
      name: "Bath M1",
      status: "unsure",
      candidates: [
        { id: "bath-m1", label: "Bath Buccaneers M1" },
        { id: "bath-m1b", label: "Bath M1" },
      ],
    });
    expect(await findTeam("Hawks", sources())).toMatchObject({ status: "unsure" });
    expect((await findTeam("Hawks 1s", sources())) as { status: string }).toMatchObject({ status: "unsure" });
  });

  it("links a club's only team from its name alone, and finds nothing for a club not there", async () => {
    expect(await findTeam("Witney", sources())).toMatchObject({ status: "linked", teamId: "solo" });
    expect(await findTeam("Banbury M1", sources())).toEqual({ name: "Banbury M1", status: "not_found" });
    expect(await findTeam("M1", sources())).toEqual({ name: "M1", status: "not_found" });
  });

  it("links a name linked by hand before, without searching", async () => {
    const remembered = remember({}, "Bath M1", { id: "bath-m1", label: "Bath Buccaneers M1" });
    const offline: LinkSources = { remembered, search: () => Promise.reject(new Error("offline")) };
    expect(await findTeam("bath m1st xi", offline)).toMatchObject({ status: "linked", via: "remembered", teamId: "bath-m1" });
    await expect(findTeam("Hawks M1", offline)).rejects.toThrow("offline");
  });
});

describe("autoLinkTeams", () => {
  const doc = (home: string, away: string) => {
    const d = matchDoc();
    d.teams.home.name = home;
    d.teams.away.name = away;
    return d;
  };

  it("links what it can, keeps the names as typed, and says how each side went", async () => {
    const res = await autoLinkTeams(doc("Hawks M1", "Bath M1"), undefined, sources());
    expect(res.document.teams.home).toMatchObject({ name: "Hawks M1", teamId: "hawks-m1" });
    expect(res.document.teams.away.teamId).toBeNull();
    expect(res.checks.home).toMatchObject({ status: "linked" });
    expect(res.checks.away).toMatchObject({ status: "unsure" });
    expect(res.changed).toBe(true);
  });

  it("doesn't ask again about a name already checked, or relink one the umpire unlinked", async () => {
    const first = await autoLinkTeams(doc("Hawks M1", "Bath M1"), undefined, sources());
    const unlinked = { ...first.document, teams: { ...first.document.teams, home: { ...first.document.teams.home, teamId: null } } };
    const again = await autoLinkTeams(unlinked, first.checks, { remembered: {}, search: () => Promise.reject(new Error("no search expected")) });
    expect(again.changed).toBe(false);
    expect(again.document.teams.home.teamId).toBeNull();
    // Renamed since: looked up again.
    const renamed = { ...unlinked, teams: { ...unlinked.teams, away: { ...unlinked.teams.away, name: "Bath Buccaneers M1" } } };
    expect((await autoLinkTeams(renamed, first.checks, sources())).document.teams.away.teamId).toBe("bath-m1");
  });

  it("never links both sides to the same team", async () => {
    const res = await autoLinkTeams(doc("Hawks M1", "Oxford Hawks Men's 1st XI"), undefined, sources());
    expect(res.document.teams.home.teamId).toBe("hawks-m1");
    expect(res.document.teams.away.teamId).toBeNull();
    expect(res.checks.away).toMatchObject({ status: "unsure" });
  });
});
