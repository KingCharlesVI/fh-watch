import * as Notifications from "expo-notifications";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { ActivityIndicator, View, useColorScheme } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { notificationTarget } from "@/services/push";
import { useAppointmentSync } from "@/state/appointments";
import { AuthProvider, useAuth } from "@/state/auth";
import { ONLINE } from "@/config";
import { useSyncTriggers, useUploadReminders, useWatchInbox } from "@/state/sync";
import { useLiveConfigSync } from "@/services/live";
import { useUpdateChecks } from "@/state/updates";
import { takeNewEntries } from "@/state/whats-new";
import { useHeaderOptions } from "@/ui/header";
import { useColors } from "@/ui/theme";

export default function RootLayout() {
  const scheme = useColorScheme();
  const c = useColors();
  const base = scheme === "dark" ? DarkTheme : DefaultTheme;
  return (
    <SafeAreaProvider>
      <ThemeProvider
        value={{ ...base, colors: { ...base.colors, primary: c.primary, background: c.background, card: c.card, text: c.text, border: c.border } }}
      >
        <AuthProvider>
          <Navigator />
        </AuthProvider>
        <StatusBar style="auto" />
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function Navigator() {
  const { status } = useAuth();
  const c = useColors();
  const header = useHeaderOptions();
  const signedIn = status === "signedIn";
  // Alpha has no accounts: the app is always open, and watch matches come straight in.
  const open = !ONLINE || signedIn;
  useWatchInbox(open);
  useSyncTriggers(ONLINE && signedIn);
  useLiveConfigSync(ONLINE && signedIn);
  useUploadReminders(ONLINE && signedIn);
  useAppointmentSync(ONLINE && signedIn);
  useUpdateChecks();

  // After an update, What's new opens once, with what changed since it last did.
  useEffect(() => {
    if (!open) return;
    void takeNewEntries().then((count) => {
      if (count > 0) router.push({ pathname: "/whats-new", params: { new: String(count) } });
    });
  }, [open]);

  // A tapped notification opens its match (or its editor, when teams need linking); an upload reminder, the match.
  const lastResponse = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!ONLINE || !signedIn || !lastResponse) return;
    const target = notificationTarget(lastResponse);
    if (target) router.push(target as never);
  }, [signedIn, lastResponse]);

  if (ONLINE && status === "loading") {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: c.background }}>
        <ActivityIndicator color={c.primary} />
      </View>
    );
  }

  return (
    <Stack
      screenOptions={{
        ...header,
        contentStyle: { backgroundColor: c.background },
      }}
    >
      <Stack.Protected guard={open}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="match/[id]/index" options={{ title: "Match" }} />
        <Stack.Screen name="match/[id]/edit" options={{ title: "Edit match" }} />
        <Stack.Screen name="match/[id]/red-card/[seq]" options={{ title: "Red card report" }} />
        <Stack.Screen name="match/[id]/share" options={{ title: "Share", presentation: "modal" }} />
        <Stack.Screen name="match/[id]/video" options={{ title: "Match video" }} />
        {/* Setup on phone: the watch opens this (fhmatchcentre://setup). */}
        <Stack.Screen name="setup" options={{ title: "Set up a match" }} />
        <Stack.Screen name="upcoming/[id]" options={{ title: "Upcoming match" }} />
        <Stack.Screen name="checklist" options={{ title: "Pre-match checklist" }} />
        <Stack.Screen name="availability" options={{ title: "Availability" }} />
        <Stack.Screen name="whats-new" options={{ title: "What's new" }} />
        <Stack.Screen name="live-display" options={{ title: "Dugout display" }} />
      </Stack.Protected>
      <Stack.Protected guard={!open}>
        <Stack.Screen name="login" options={{ headerShown: false }} />
        <Stack.Screen name="register" options={{ title: "Create an account" }} />
        <Stack.Screen name="forgot-password" options={{ title: "Reset your password" }} />
      </Stack.Protected>
    </Stack>
  );
}
