import type { KeyValueStorage } from "./upcoming";

/**
 * The pre-match checklist, on each upcoming match: things to do at the ground, and things
 * to agree with the other umpire before the push-back. One list for every match, the
 * umpire's own to change; ticks are kept per match. All of it stays on the phone.
 */
export type ChecklistSection = "do" | "talk";

export interface ChecklistItem {
  id: string;
  section: ChecklistSection;
  text: string;
  /** What it covers, under the item in smaller type. */
  detail?: string;
}

export const DEFAULT_CHECKLIST: readonly ChecklistItem[] = [
  { id: "whistle", section: "do", text: "Whistle, and a spare" },
  { id: "cards", section: "do", text: "Green, yellow and red cards" },
  { id: "watch", section: "do", text: "Watch charged, match sent to it" },
  { id: "pitch", section: "do", text: "Pitch checked: goals, nets, lines, flags" },
  { id: "captains", section: "do", text: "Captains met: colours, team sheets, toss" },
  { id: "kit", section: "do", text: "Keepers' kit and jewellery checked" },
  { id: "side", section: "talk", text: "Side", detail: "Stronger team's attack in the 1st vs. 2nd half; table and coaches vs. fans" },
  { id: "time-in-out", section: "talk", text: "Time in and out", detail: "End of half, cards (especially green), injuries" },
  { id: "support-ps", section: "talk", text: "Support at a penalty stroke", detail: "Positioning, the ball crossing the line" },
  {
    id: "support-pc",
    section: "talk",
    text: "Support at a penalty corner",
    detail:
      "Positioning, looking for help, signalling the help, asking for a consultation, unsighted decisions, angle of the shot, height of a ball striking a runner, third-party obstruction, sliding attackers",
  },
  { id: "support-23", section: "talk", text: "Support in the 23m area", detail: "Upgrades, trading on the rectangle of responsibility, unsighted decisions" },
  {
    id: "areas",
    section: "talk",
    text: "Sharing and trading areas of responsibility",
    detail: "Frontside vs. backside of the play rectangle, towards and away from the circle, middle of the pitch, helping across the pitch, sidelines at centre",
  },
  { id: "communication", section: "talk", text: "Communication", detail: "Advantage, play on, nothing" },
  { id: "aerials", section: "talk", text: "Aerials", detail: "One up, one down for long balls; a dual decision for short or angled passes" },
  {
    id: "management",
    section: "talk",
    text: "Management",
    detail: "Cards and the control elevator, going back after advantage, confirming next steps in the neutral zone vs. upgrades",
  },
  {
    id: "other",
    section: "talk",
    text: "Other issues",
    detail: "Extra time, coin toss, ball people, pitch run-off, watering, temper of the game, significance, team histories",
  },
];

/** The saved list, or the defaults if it's never been changed or can't be read. */
export function readChecklist(saved: string | null | undefined): ChecklistItem[] {
  if (!saved) return [...DEFAULT_CHECKLIST];
  try {
    const parsed = JSON.parse(saved) as unknown;
    if (!Array.isArray(parsed)) return [...DEFAULT_CHECKLIST];
    return parsed.filter(
      (i): i is ChecklistItem =>
        typeof i === "object" && i !== null && typeof i.id === "string" && typeof i.text === "string" &&
        (i.section === "do" || i.section === "talk") &&
        (i.detail === undefined || typeof i.detail === "string"),
    );
  } catch {
    return [...DEFAULT_CHECKLIST];
  }
}

/** Ticks for one match, and when they last changed, so old ones can be cleared. */
interface MatchTicks {
  ids: string[];
  at: string;
}

/** Ticks are let go once untouched this long: the match is long played by then. */
const KEEP_TICKS_MS = 60 * 24 * 60 * 60 * 1000;

function readTicks(saved: string | null | undefined): Record<string, MatchTicks> {
  if (!saved) return {};
  try {
    const parsed = JSON.parse(saved) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    const out: Record<string, MatchTicks> = {};
    for (const [id, t] of Object.entries(parsed as Record<string, unknown>)) {
      const ticks = t as MatchTicks;
      if (Array.isArray(ticks?.ids) && typeof ticks.at === "string") out[id] = { ids: ticks.ids.filter((x) => typeof x === "string"), at: ticks.at };
    }
    return out;
  } catch {
    return {};
  }
}

/** How far along a match is: ticks counted only for items still on the list. */
export function checklistProgress(items: readonly ChecklistItem[], ticked: readonly string[]): { done: number; total: number } {
  return { done: items.filter((i) => ticked.includes(i.id)).length, total: items.length };
}

export interface ChecklistState {
  items: ChecklistItem[];
  ticks: Record<string, MatchTicks>;
}

/**
 * The list and the ticks, each one small JSON value, read once. Changes build on the state
 * as it is now, so two at once both land (as in upcomingStore).
 */
export function checklistStore(storage: KeyValueStorage, now: () => number = Date.now, keys = { items: "checklist.items", ticks: "checklist.ticks" }) {
  let state: ChecklistState | null = null;
  const listeners = new Set<() => void>();
  const set = (next: ChecklistState) => {
    state = next;
    for (const l of listeners) l();
  };

  let loading: Promise<void> | null = null;
  async function load(): Promise<ChecklistState> {
    await (loading ??= Promise.all([storage.getItem(keys.items).catch(() => null), storage.getItem(keys.ticks).catch(() => null)]).then(([items, ticks]) => {
      if (state === null) set({ items: readChecklist(items), ticks: readTicks(ticks) });
    }));
    return state!;
  }

  async function setItems(change: (current: ChecklistItem[]) => ChecklistItem[] | null) {
    await load();
    const next = change(state!.items);
    set({ ...state!, items: next ?? [...DEFAULT_CHECKLIST] });
    // null goes back to the defaults, and keeps following them if they change.
    await storage.setItem(keys.items, next ? JSON.stringify(next) : "");
  }

  return {
    load,
    /** null until loaded. */
    current: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    async toggle(matchId: string, itemId: string) {
      await load();
      const ids = state!.ticks[matchId]?.ids ?? [];
      const nextIds = ids.includes(itemId) ? ids.filter((i) => i !== itemId) : [...ids, itemId];
      const cutoff = now() - KEEP_TICKS_MS;
      const ticks = Object.fromEntries(Object.entries(state!.ticks).filter(([id, t]) => id !== matchId && Date.parse(t.at) >= cutoff));
      ticks[matchId] = { ids: nextIds, at: new Date(now()).toISOString() };
      set({ ...state!, ticks });
      await storage.setItem(keys.ticks, JSON.stringify(ticks));
    },
    add: (section: ChecklistSection, text: string, id: string) =>
      setItems((items) => {
        const trimmed = text.trim();
        return trimmed ? [...items, { id, section, text: trimmed }] : items;
      }),
    remove: (itemId: string) => setItems((items) => items.filter((i) => i.id !== itemId)),
    restoreDefaults: () => setItems(() => null),
  };
}
