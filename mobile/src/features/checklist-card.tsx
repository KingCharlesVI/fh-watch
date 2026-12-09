import { router } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { type ChecklistItem, checklistProgress } from "@/core/checklist";
import { checklist, useChecklist } from "@/state/checklist";
import { Button, Ionicons, Text, T } from "@/ui/kit";
import { radius, space, useColors } from "@/ui/theme";

/**
 * The pre-match checklist on an upcoming match: what to do at the ground, then what to
 * agree with the other umpire. Folded away until it's opened.
 */
export function ChecklistCard({ matchId, colleague }: { matchId: string; colleague?: string }) {
  const c = useColors();
  const state = useChecklist();
  const [open, setOpen] = useState(false);
  if (!state) return null;

  const ticked = state.ticks[matchId]?.ids ?? [];
  const { done, total } = checklistProgress(state.items, ticked);
  const sections = [
    { title: "To do", items: state.items.filter((i) => i.section === "do") },
    { title: colleague ? `Talk to ${colleague}` : "Talk to your colleague", items: state.items.filter((i) => i.section === "talk") },
  ].filter((s) => s.items.length > 0);

  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Pre-match checklist, ${done} of ${total} done`}
        onPress={() => setOpen(!open)}
        style={styles.header}
      >
        <T variant="heading" style={{ flex: 1 }}>
          Pre-match checklist
        </T>
        {total > 0 && (
          <Text style={{ color: done === total ? c.primary : c.muted, fontWeight: "600", fontVariant: ["tabular-nums"] }}>
            {done}/{total}
          </Text>
        )}
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={18} color={c.muted} />
      </Pressable>

      {open && (
        <View style={{ gap: space.md }}>
          {sections.map((s) => (
            <View key={s.title} style={{ gap: 2 }}>
              <T variant="label" style={{ color: c.muted }}>
                {s.title}
              </T>
              {s.items.map((item) => (
                <Tick key={item.id} item={item} done={ticked.includes(item.id)} onPress={() => void checklist.toggle(matchId, item.id)} />
              ))}
            </View>
          ))}
          {total === 0 && <T variant="muted">The list is empty.</T>}
          <View style={{ alignSelf: "flex-start" }}>
            <Button title="Edit the list" variant="ghost" icon="create-outline" small onPress={() => router.push("/checklist")} />
          </View>
        </View>
      )}
    </View>
  );
}

function Tick({ item, done, onPress }: { item: ChecklistItem; done: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: done }} onPress={onPress} style={styles.tick}>
      <Ionicons name={done ? "checkbox" : "square-outline"} size={22} color={done ? c.primary : c.muted} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontSize: 15, color: done ? c.muted : c.text, textDecorationLine: done ? "line-through" : "none" }}>{item.text}</Text>
        {item.detail && <T variant="small">{item.detail}</T>}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, padding: space.lg, gap: space.md },
  header: { flexDirection: "row", alignItems: "center", gap: space.sm },
  tick: { flexDirection: "row", alignItems: "flex-start", gap: space.md, paddingVertical: 7 },
});
