import Storage from "expo-sqlite/kv-store";
import { useEffect, useSyncExternalStore } from "react";
import { type ChecklistState, checklistStore } from "@/core/checklist";

/** The pre-match checklist and each match's ticks, kept on the phone only. */
export const checklist = checklistStore(Storage);

/** null until it's loaded. */
export function useChecklist(): ChecklistState | null {
  useEffect(() => {
    void checklist.load();
  }, []);
  return useSyncExternalStore(checklist.subscribe, checklist.current);
}
