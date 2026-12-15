import type { TeamSide } from "@fh/shared";
import { router } from "expo-router";
import { Alert, View } from "react-native";
import { errorMessage } from "@/core/api";
import type { LocalMatch } from "@/core/store";
import type { Candidate } from "@/core/team-links";
import { sync } from "@/services";
import { rememberTeamLink } from "@/services/team-links";
import { Banner, Button, T } from "@/ui/kit";
import { space } from "@/ui/theme";

const SIDES: TeamSide[] = ["home", "away"];

/**
 * How linking the teams by themselves went: the ones linked, to check at a glance, and the ones
 * it couldn't be sure of, with the teams it found to pick from.
 */
export function TeamChecks({ match: m }: { match: LocalMatch }) {
  const doc = m.document;
  const checks = m.teamChecks;
  if (!doc || !checks) return null;

  const auto = SIDES.flatMap((side) => {
    const c = checks[side];
    return c?.status === "linked" && c.via !== "picked" && doc.teams[side].teamId === c.teamId ? [{ side, check: c }] : [];
  });
  const unresolved = SIDES.flatMap((side) => {
    const c = checks[side];
    return c && c.status !== "linked" && doc.teams[side].teamId === null && c.name === doc.teams[side].name ? [{ side, check: c }] : [];
  });

  async function pick(side: TeamSide, team: Candidate) {
    const current = (await sync.get(m.id))?.document;
    if (!current) return;
    const name = current.teams[side].name;
    try {
      await sync.setTeamChecks(
        m.id,
        { ...checks, [side]: { name, status: "linked", via: "picked", teamId: team.id, label: team.label } },
        { ...current, teams: { ...current.teams, [side]: { ...current.teams[side], teamId: team.id } } },
      );
      await rememberTeamLink(name, team);
    } catch (err) {
      Alert.alert("Couldn't link the team", errorMessage(err));
    }
  }

  return (
    <>
      {unresolved.length > 0 && (
        <Banner tone="warn" icon="link-outline" title="Check the teams" action={<Button small variant="outline" title="Edit match" onPress={() => router.push(`/match/${m.id}/edit`)} />}>
          <View style={{ gap: space.sm }}>
            {unresolved.map(({ side, check }) =>
              check.status === "unsure" ? (
                <View key={side} style={{ gap: space.xs }}>
                  <T>“{check.name}” could be any of these. Which is it?</T>
                  {check.candidates.map((c) => (
                    <Button key={c.id} small variant="outline" title={c.label} icon="link-outline" onPress={() => void pick(side, c)} />
                  ))}
                </View>
              ) : (
                <T key={side}>“{check.name}” isn&apos;t in the club directory. Link it in Edit match if it&apos;s there under another name, or leave it unlinked.</T>
              ),
            )}
          </View>
        </Banner>
      )}
      {auto.length > 0 && (
        <Banner icon="link-outline" title={auto.length === 1 ? "Team linked automatically" : "Teams linked automatically"} action={<Button small variant="ghost" title="Change" onPress={() => router.push(`/match/${m.id}/edit`)} />}>
          {auto.map(({ check }) => `${check.name} → ${check.label}`).join("\n")}
        </Banner>
      )}
    </>
  );
}

/** Whether a side couldn't be linked by itself and is still waiting for the umpire. */
export function needsTeamCheck(m: LocalMatch): boolean {
  const doc = m.document;
  if (!doc || !m.teamChecks) return false;
  return SIDES.some((side) => {
    const c = m.teamChecks![side];
    return c !== undefined && c.status !== "linked" && doc.teams[side].teamId === null && c.name === doc.teams[side].name;
  });
}
