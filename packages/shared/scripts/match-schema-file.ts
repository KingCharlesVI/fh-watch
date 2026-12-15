import { fileURLToPath } from "node:url";
import { buildLiveJsonSchema, buildMatchJsonSchema } from "../src/json-schema.js";

/** Committed JSON Schema the watch apps build against. */
export const MATCH_SCHEMA_PATH = fileURLToPath(new URL("../../../schema/match.schema.json", import.meta.url));

export function serializeMatchJsonSchema(): string {
  return JSON.stringify(buildMatchJsonSchema(), null, 2) + "\n";
}

/** The dugout display's snapshot, likewise. */
export const LIVE_SCHEMA_PATH = fileURLToPath(new URL("../../../schema/live.schema.json", import.meta.url));

export function serializeLiveJsonSchema(): string {
  return JSON.stringify(buildLiveJsonSchema(), null, 2) + "\n";
}
