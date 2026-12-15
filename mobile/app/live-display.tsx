import type { LiveDisplay } from "@fh/shared";
import * as Clipboard from "expo-clipboard";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Switch, View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { errorMessage } from "@/core/api";
import { api } from "@/services";
import { setLiveDisplayOn, useLiveDisplayOn } from "@/services/live";
import { Banner, Button, Card, Row, Screen, T } from "@/ui/kit";
import { space } from "@/ui/theme";
import { watchSyncAvailable } from "../modules/watch-sync";

/**
 * The dugout display: a page (on an iPad by the pitch, say) showing the clock, the score and the
 * suspensions as the watch runs them. The watch sends them to the server itself, so this app
 * needn't be open; this screen turns it on and shows the address.
 */
export default function LiveDisplayScreen() {
  const on = useLiveDisplayOn();
  const [display, setDisplay] = useState<LiveDisplay | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [switching, setSwitching] = useState(false);

  const load = useCallback(async () => {
    setProblem(null);
    try {
      setDisplay(await api.liveDisplay());
    } catch (err) {
      setProblem(errorMessage(err));
    }
  }, []);

  useEffect(() => void load(), [load]);

  async function toggle(value: boolean) {
    setSwitching(true);
    try {
      await setLiveDisplayOn(value);
    } catch (err) {
      Alert.alert("Couldn't turn it on", errorMessage(err));
    } finally {
      setSwitching(false);
    }
  }

  function reset() {
    Alert.alert("New address?", "The display's current address stops working. Open the new one on the display.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "New address",
        style: "destructive",
        onPress: async () => {
          try {
            setDisplay(await api.resetLiveDisplay());
          } catch (err) {
            Alert.alert("Couldn't change the address", errorMessage(err));
          }
        },
      },
    ]);
  }

  return (
    <Screen>
      {!watchSyncAvailable && (
        <Banner tone="warn" icon="watch-outline" title="No watch sync on this phone">
          The display needs the watch app on a watch paired with this phone.
        </Banner>
      )}

      <Card>
        <Row style={{ alignItems: "center" }}>
          <View style={{ flex: 1 }}>
            <T>Send matches to the display</T>
            <T variant="small">
              Your watch sends the clock, score and cards itself during every match, through this phone&apos;s connection (or its own). This app
              needn&apos;t be open, and the phone can be locked.
            </T>
          </View>
          {switching ? <ActivityIndicator /> : <Switch value={on} onValueChange={(v) => void toggle(v)} disabled={!watchSyncAvailable} />}
        </Row>
      </Card>

      <Card title="Open this on the display" style={{ alignItems: "center" }}>
        {display ? (
          <>
            <View style={{ padding: space.md, backgroundColor: "#FFFFFF", borderRadius: 12 }}>
              <QRCode value={display.url} size={200} backgroundColor="#FFFFFF" color="#000000" />
            </View>
            <T variant="muted" style={{ textAlign: "center" }}>
              {display.url}
            </T>
            <T variant="small" style={{ textAlign: "center" }}>
              It always shows your latest match, so the same address works every week. Anyone with it can see the match.
            </T>
          </>
        ) : problem ? (
          <>
            <T variant="muted">{problem}</T>
            <Button title="Try again" variant="outline" icon="refresh" onPress={() => void load()} />
          </>
        ) : (
          <ActivityIndicator />
        )}
      </Card>

      {display && (
        <Row>
          <View style={{ flex: 1 }}>
            <Button
              title={copied ? "Copied" : "Copy address"}
              variant="outline"
              icon={copied ? "checkmark" : "copy-outline"}
              onPress={async () => {
                await Clipboard.setStringAsync(display.url);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button title="New address" variant="ghost" icon="refresh" onPress={reset} />
          </View>
        </Row>
      )}
    </Screen>
  );
}
