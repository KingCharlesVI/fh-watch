import { type MatchVideo, formatVideoTime, parseVideoTime, periodLabel, videoUrlProblem } from "@fh/shared";
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, Alert } from "react-native";
import { errorMessage } from "@/core/api";
import { api } from "@/services";
import { useMatch } from "@/state/sync";
import { Button, Card, Empty, Field, Screen, T } from "@/ui/kit";
import { space, useColors } from "@/ui/theme";

/**
 * The match's video: its link, and where in it each period started, from which every goal and
 * card is placed. Moments can be placed one by one on the website, where the video plays beside
 * them; those are kept here.
 */
export default function MatchVideoScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { row } = useMatch(id);
  const c = useColors();
  const [video, setVideo] = useState<MatchVideo | null | undefined>(undefined);
  const [url, setUrl] = useState("");
  const [starts, setStarts] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    api
      .getMatch(id)
      .then((full) => {
        setVideo(full.video ?? null);
        setUrl(full.video?.url ?? "");
        setStarts(Object.fromEntries((full.video?.periodStarts ?? []).map((p) => [p.period, formatVideoTime(p.atSec)])));
      })
      .catch((err) => setLoadError(errorMessage(err)));
  }, [id]);

  const doc = row?.match.document;
  if (loadError) {
    return (
      <Screen>
        <Empty icon="cloud-offline-outline" title="Couldn't load the video">
          {loadError}
        </Empty>
      </Screen>
    );
  }
  if (!doc || video === undefined) {
    return (
      <Screen>
        <ActivityIndicator color={c.primary} style={{ marginTop: space.xl }} />
      </Screen>
    );
  }

  const periods = [...new Set(doc.events.filter((e) => e.type === "period_start").map((e) => e.period))].sort((a, b) => a - b);
  const urlProblem = url.trim() ? videoUrlProblem(url.trim()) : null;
  const typed = Object.entries(starts).filter(([, v]) => v.trim());
  const badTime = typed.some(([, v]) => parseVideoTime(v) === null);

  async function save() {
    setBusy(true);
    try {
      await api.putVideo(id, {
        url: url.trim(),
        periodStarts: typed.map(([p, v]) => ({ period: Number(p), atSec: parseVideoTime(v)! })),
        moments: video?.moments ?? [],
      });
      router.back();
    } catch (err) {
      Alert.alert("Couldn't save the video", errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function remove() {
    Alert.alert("Take the video off this match?", undefined, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () =>
          void api
            .deleteVideo(id)
            .then(() => router.back())
            .catch((err) => Alert.alert("Couldn't remove the video", errorMessage(err))),
      },
    ]);
  }

  return (
    <Screen>
      <Card title="Link">
        <Field
          label="Video link"
          value={url}
          onChangeText={setUrl}
          placeholder="https://youtu.be/…"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          hint="YouTube, Veo, or a video file (.mp4)."
          error={urlProblem ?? undefined}
        />
      </Card>
      <Card title="When each period started">
        <T variant="small">
          Where in the video the first whistle went, as minutes and seconds (1:02:03 for over an hour). If the recording runs through the
          breaks, that&apos;s all it needs; if it was paused or cut between periods, give the others too.
        </T>
        {periods.map((p) => {
          const v = starts[p] ?? "";
          return (
            <Field
              key={p}
              label={`${periodLabel(doc.settings.periods, p)} started at`}
              value={v}
              placeholder="0:00"
              keyboardType="numbers-and-punctuation"
              onChangeText={(text) => setStarts((s) => ({ ...s, [p]: text }))}
              error={v.trim() && parseVideoTime(v) === null ? "Minutes and seconds, like 3:15" : undefined}
            />
          );
        })}
        {(video?.moments.length ?? 0) > 0 && <T variant="small">Moments placed by hand on the website are kept.</T>}
      </Card>
      <Button title="Save video" icon="checkmark-outline" loading={busy} disabled={!url.trim() || !!urlProblem || badTime} onPress={() => void save()} />
      {video && <Button title="Remove video" variant="ghost" icon="trash-outline" onPress={remove} />}
    </Screen>
  );
}
