import Storage from "expo-sqlite/kv-store";
import * as SecureStore from "expo-secure-store";
import { useEffect, useSyncExternalStore } from "react";
import { API_URL } from "@/config";
import { WatchSync, watchSyncAvailable } from "../../modules/watch-sync";
import { api } from "./index";

/**
 * The dugout display. The watch sends the match in play to the API itself, so this app needn't
 * be open: all the phone does is give the watch what it needs, the API's address and a send
 * token that can do nothing but that, kept on the watch until the display is turned off.
 */
const ON_KEY = "liveDisplayOn";
const TOKEN_KEY = "liveSendToken";

let on = false;
let loaded = false;
const listeners = new Set<() => void>();

const notify = () => {
  for (const l of listeners) l();
};

async function load() {
  if (loaded) return;
  loaded = true;
  on = (await Storage.getItem(ON_KEY).catch(() => null)) === "1";
  notify();
}

/** The token this phone gave its watch, or a new one (which stops any earlier one working). */
async function sendToken(fresh: boolean): Promise<string> {
  const saved = fresh ? null : await SecureStore.getItemAsync(TOKEN_KEY).catch(() => null);
  if (saved) return saved;
  const { token } = await api.liveSendToken();
  await SecureStore.setItemAsync(TOKEN_KEY, token);
  return token;
}

/**
 * Turns the display on or off on the watch. Turning it on by hand gets a new token (in case
 * another phone has replaced this one's), so it needs a signal; it throws if the token can't be
 * had, and nothing changes.
 */
export async function setLiveDisplayOn(value: boolean, { freshToken = true } = {}) {
  await load();
  const token = value ? await sendToken(freshToken) : null;
  await WatchSync.setLiveConfig(value, API_URL, token);
  on = value;
  notify();
  await Storage.setItem(ON_KEY, value ? "1" : "0").catch(() => {});
}

/** On signing out: the watch stops sending, and the next umpire on this phone gets their own token. */
export async function turnOffLiveDisplay() {
  await WatchSync.setLiveConfig(false, API_URL, null).catch(() => false);
  await SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {});
  on = false;
  notify();
  await Storage.setItem(ON_KEY, "0").catch(() => {});
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  void load();
  return () => void listeners.delete(listener);
}

export function useLiveDisplayOn(): boolean {
  return useSyncExternalStore(subscribe, () => on);
}

/**
 * Signed in: gives the watch the display's settings again whenever the app starts, so a watch
 * that was reset, reinstalled or swapped gets them without the umpire doing anything.
 */
export function useLiveConfigSync(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !watchSyncAvailable) return;
    void (async () => {
      await load();
      if (on) await setLiveDisplayOn(true, { freshToken: false }).catch((err) => console.warn("Couldn't set up the dugout display on the watch", err));
    })();
  }, [enabled]);
}
