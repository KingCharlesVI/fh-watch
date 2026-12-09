import { randomUUID } from "expo-crypto";
import { useState } from "react";
import { Alert, Pressable, View } from "react-native";
import type { ChecklistSection } from "@/core/checklist";
import { checklist, useChecklist } from "@/state/checklist";
import { Button, Card, Field, Ionicons, List, Screen, T, Text } from "@/ui/kit";
import { space, useColors } from "@/ui/theme";

/** The pre-match checklist's items, the same on every upcoming match. */
export default function ChecklistScreen() {
  const state = useChecklist();
  if (!state) return <Screen>{null}</Screen>;

  return (
    <Screen>
      <T variant="muted">The same list is on every upcoming match. Ticks are kept for each match.</T>
      <Section section="do" title="To do" />
      <Section section="talk" title="Talk to your colleague" />
      <Button
        title="Go back to the suggested list"
        variant="ghost"
        icon="refresh-outline"
        onPress={() =>
          Alert.alert("Go back to the suggested list?", "Items you've added are taken off.", [
            { text: "Keep mine", style: "cancel" },
            { text: "Go back", style: "destructive", onPress: () => void checklist.restoreDefaults() },
          ])
        }
      />
    </Screen>
  );
}

function Section({ section, title }: { section: ChecklistSection; title: string }) {
  const c = useColors();
  const items = useChecklist()?.items.filter((i) => i.section === section) ?? [];
  const [text, setText] = useState("");
  const add = () => {
    if (!text.trim()) return;
    void checklist.add(section, text, randomUUID());
    setText("");
  };

  return (
    <Card title={title}>
      {items.length > 0 && (
        <List>
          {items.map((item) => (
            <View key={item.id} style={{ flexDirection: "row", alignItems: "center", gap: space.sm, paddingLeft: space.md }}>
              <View style={{ flex: 1, gap: 2, paddingVertical: space.md }}>
                <Text style={{ fontSize: 15 }}>{item.text}</Text>
                {item.detail && <T variant="small">{item.detail}</T>}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Remove ${item.text}`}
                onPress={() => void checklist.remove(item.id)}
                hitSlop={8}
                style={{ padding: space.md }}
              >
                <Ionicons name="close" size={20} color={c.muted} />
              </Pressable>
            </View>
          ))}
        </List>
      )}
      <Field label="Add an item" value={text} onChangeText={setText} onSubmitEditing={add} returnKeyType="done" submitBehavior="submit" />
      <Button title="Add" variant="outline" icon="add" onPress={add} disabled={!text.trim()} />
    </Card>
  );
}
