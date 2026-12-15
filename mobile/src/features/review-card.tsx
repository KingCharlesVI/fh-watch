import Ionicons from "@expo/vector-icons/Ionicons";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { RATING_LABELS, REVIEW_NOTES_MAX } from "@/core/review";
import type { LocalMatch } from "@/core/store";
import { ONLINE } from "@/config";
import { sync } from "@/services";
import { Button, Card, Field, T } from "@/ui/kit";
import { space, useColors } from "@/ui/theme";

/**
 * The umpire's own review: how it went, out of 5, and notes. Saved on the phone straight away;
 * in the beta it goes to the website too once the match is uploaded, where only they can see it.
 */
export function ReviewCard({ match: m }: { match: LocalMatch }) {
  const c = useColors();
  const saved = m.review;
  const [rating, setRating] = useState<number | null>(saved?.rating ?? null);
  const [notes, setNotes] = useState(saved?.notes ?? "");
  const [editing, setEditing] = useState(false);

  // The website's copy, in case it was written there.
  useFocusEffect(
    useCallback(() => {
      if (ONLINE) void sync.pullReview(m.id).catch(() => {});
    }, [m.id]),
  );
  // Follows the saved review until the umpire starts changing it.
  useEffect(() => {
    if (editing) return;
    setRating(saved?.rating ?? null);
    setNotes(saved?.notes ?? "");
  }, [saved?.rating, saved?.notes, editing]);

  const dirty = rating !== (saved?.rating ?? null) || notes.trim() !== (saved?.notes ?? "").trim();

  async function save() {
    await sync.saveReview(m.id, rating, notes.trim());
    setEditing(false);
    if (ONLINE) void sync.pushReviews().catch(() => {});
  }

  return (
    <Card title="Your review">
      <T variant="small">How it went and what to work on, for yourself. Only you see it{ONLINE ? ", here and on the website" : ""}.</T>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }} accessibilityRole="radiogroup" accessibilityLabel="How did it go?">
        {RATING_LABELS.map((label, i) => {
          const value = i + 1;
          return (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityState={{ selected: rating === value }}
              accessibilityLabel={`${value} out of 5: ${label}`}
              hitSlop={4}
              onPress={() => {
                setEditing(true);
                setRating(rating === value ? null : value);
              }}
              style={{ padding: 4 }}
            >
              <Ionicons name={rating !== null && value <= rating ? "star" : "star-outline"} size={28} color={rating !== null && value <= rating ? "#F59E0B" : c.muted} />
            </Pressable>
          );
        })}
        <T variant="muted" style={{ marginLeft: space.sm }}>
          {rating ? RATING_LABELS[rating - 1] : "Not rated"}
        </T>
      </View>
      <Field
        label="Notes"
        value={notes}
        multiline
        maxLength={REVIEW_NOTES_MAX}
        placeholder="Decisions to look at again, positioning, working with your colleague…"
        onChangeText={(v) => {
          setEditing(true);
          setNotes(v);
        }}
      />
      {dirty && <Button title="Save review" icon="checkmark-outline" onPress={() => void save()} />}
      {!dirty && saved && !saved.synced && ONLINE && (
        <T variant="small">{m.baseRevision === null ? "Saved on this phone. It goes to the website once the match is uploaded." : "Saved on this phone; waiting for a connection."}</T>
      )}
    </Card>
  );
}
