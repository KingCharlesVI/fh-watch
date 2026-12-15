import { type MatchVideo, formatVideoTime, videoCanSeek, videoLinkAt, videoMoments } from "@fh/shared";
import * as Linking from "expo-linking";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { LocalMatch } from "@/core/store";
import { api } from "@/services";
import { Button, Card, Swatch, T, Text } from "@/ui/kit";
import { FONT_MONO, space, useColors } from "@/ui/theme";

/** Seconds of video before each moment, so it can be seen coming (as on the website). */
const LEAD_IN_SEC = 5;

/**
 * The match's video, once it's on the website: each goal, card and stroke at its time in the
 * video, opening there where the site allows (YouTube, a video file); Veo opens at the start.
 */
export function VideoCard({ match: m }: { match: LocalMatch }) {
  const c = useColors();
  const [video, setVideo] = useState<MatchVideo | null | undefined>(undefined);
  const uploaded = m.baseRevision !== null;

  useFocusEffect(
    useCallback(() => {
      if (!uploaded) return;
      let live = true;
      api
        .getMatch(m.id)
        .then((full) => live && setVideo(full.video ?? null))
        .catch(() => live && setVideo((v) => (v === undefined ? null : v)));
      return () => {
        live = false;
      };
    }, [m.id, uploaded]),
  );

  if (!uploaded || video === undefined || !m.document) return null;
  const doc = m.document;
  const edit = () => router.push(`/match/${m.id}/video`);
  if (!video) {
    return (
      <Card title="Video">
        <T variant="small">Add the match video (YouTube, Veo or a video file), and each goal and card links to its time in it.</T>
        <Button title="Add video" variant="outline" icon="videocam-outline" onPress={edit} />
      </Card>
    );
  }

  const moments = videoMoments(doc, video).filter((x) => x.atSec !== null);
  const seeks = videoCanSeek(video.url);
  return (
    <Card title="Video" action={<Button small variant="ghost" title="Edit" onPress={edit} />}>
      <Button title={video.provider === "veo" ? "Watch on Veo" : "Watch the video"} icon="play-circle-outline" onPress={() => void Linking.openURL(video.url)} />
      {moments.length === 0 && <T variant="small">Give where the first period started in the video (Edit), and the goals and cards appear here.</T>}
      {!seeks && moments.length > 0 && <T variant="small">This site can&apos;t open at a time: skip to these.</T>}
      {moments.map((x, i) => (
        <Pressable
          key={x.seq}
          disabled={!seeks}
          onPress={() => void Linking.openURL(videoLinkAt(video.url, Math.max(0, x.atSec! - LEAD_IN_SEC)))}
          style={[styles.row, i > 0 && { borderTopColor: c.border, borderTopWidth: StyleSheet.hairlineWidth }]}
          accessibilityRole={seeks ? "link" : undefined}
        >
          <Text style={[styles.time, { color: c.text }]}>{formatVideoTime(x.atSec!)}</Text>
          <Swatch color={doc.teams[x.team].color} size={10} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: c.text, fontWeight: x.kind === "goal" ? "700" : "400" }}>{x.label}</Text>
            <Text style={{ color: c.muted }}>
              {doc.teams[x.team].name}
              {x.player !== null ? ` #${x.player}` : ""}
            </Text>
          </View>
        </Pressable>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: 8 },
  time: { width: 64, fontFamily: FONT_MONO, fontWeight: "500", fontSize: 13 },
});
