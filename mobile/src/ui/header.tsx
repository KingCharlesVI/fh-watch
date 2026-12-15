import { StyleSheet, View } from "react-native";
import { FONT, useColors } from "./theme";

/** The header bar's background: a card with a hairline under it. */
export function HeaderBackground() {
  const c = useColors();
  return <View style={{ flex: 1, backgroundColor: c.card, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border }} />;
}

/** Header options shared by the stack and the tabs. */
export function useHeaderOptions() {
  const c = useColors();
  return {
    headerTintColor: c.text,
    headerTitleStyle: { color: c.text, fontFamily: FONT, fontWeight: "700" as const, fontSize: 18 },
    headerBackground: () => <HeaderBackground />,
    headerShadowVisible: false,
  };
}
