import { describe, expect, it } from "vitest";
import { DEFAULT_CHECKLIST, checklistProgress, checklistStore, readChecklist } from "../src/core/checklist";

const memory = () => {
  const values = new Map<string, string>();
  return {
    values,
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: async (key: string, value: string) => void values.set(key, value),
  };
};

const DAY = 24 * 60 * 60 * 1000;

describe("readChecklist", () => {
  it("gives the defaults when nothing's saved or it can't be read", () => {
    expect(readChecklist(null)).toEqual(DEFAULT_CHECKLIST);
    expect(readChecklist("")).toEqual(DEFAULT_CHECKLIST);
    expect(readChecklist("{oops")).toEqual(DEFAULT_CHECKLIST);
  });

  it("keeps an emptied list empty, and skips anything unreadable", () => {
    expect(readChecklist("[]")).toEqual([]);
    const saved = JSON.stringify([{ id: "a", section: "do", text: "Spare whistle" }, { id: "b", section: "other", text: "?" }, null]);
    expect(readChecklist(saved)).toEqual([{ id: "a", section: "do", text: "Spare whistle" }]);
  });

  it("keeps an item's detail, and skips one whose detail isn't text", () => {
    const saved = JSON.stringify([
      { id: "a", section: "talk", text: "Aerials", detail: "One up, one down" },
      { id: "b", section: "talk", text: "Side", detail: 3 },
    ]);
    expect(readChecklist(saved)).toEqual([{ id: "a", section: "talk", text: "Aerials", detail: "One up, one down" }]);
  });
});

describe("checklistProgress", () => {
  it("counts only ticks for items still on the list", () => {
    const items = [
      { id: "a", section: "do" as const, text: "A" },
      { id: "b", section: "talk" as const, text: "B" },
    ];
    expect(checklistProgress(items, ["a", "gone"])).toEqual({ done: 1, total: 2 });
  });
});

describe("checklistStore", () => {
  it("ticks per match, and keeps them after a restart", async () => {
    const storage = memory();
    const store = checklistStore(storage);
    await store.toggle("m1", "whistle");
    await store.toggle("m1", "cards");
    await store.toggle("m1", "whistle");
    await store.toggle("m2", "halves");

    const again = await checklistStore(storage).load();
    expect(again.ticks.m1?.ids).toEqual(["cards"]);
    expect(again.ticks.m2?.ids).toEqual(["halves"]);
  });

  it("lets go of ticks untouched for two months", async () => {
    const clock = { now: Date.parse("2026-09-01T12:00:00Z") };
    const store = checklistStore(memory(), () => clock.now);
    await store.toggle("old", "whistle");
    clock.now += 30 * DAY;
    await store.toggle("recent", "whistle");
    clock.now += 31 * DAY;
    await store.toggle("new", "whistle");
    expect(Object.keys(store.current()!.ticks).sort()).toEqual(["new", "recent"]);
  });

  it("adds and removes items, and goes back to the defaults", async () => {
    const storage = memory();
    const store = checklistStore(storage);
    await store.add("talk", "  Shootout order  ", "x1");
    await store.add("do", "   ", "x2");
    await store.remove("whistle");

    const items = (await checklistStore(storage).load()).items;
    expect(items.at(-1)).toEqual({ id: "x1", section: "talk", text: "Shootout order" });
    expect(items.some((i) => i.id === "x2" || i.id === "whistle")).toBe(false);

    await store.restoreDefaults();
    expect(store.current()!.items).toEqual(DEFAULT_CHECKLIST);
    expect((await checklistStore(storage).load()).items).toEqual(DEFAULT_CHECKLIST);
  });

  it("builds a tick made while loading on what was saved", async () => {
    const storage = memory();
    storage.values.set("checklist.ticks", JSON.stringify({ m1: { ids: ["cards"], at: new Date().toISOString() } }));
    const store = checklistStore(storage);
    void store.load();
    await store.toggle("m1", "whistle");
    expect(store.current()!.ticks.m1?.ids).toEqual(["cards", "whistle"]);
  });
});
