import { writeFileSync } from "node:fs";
import { LIVE_SCHEMA_PATH, MATCH_SCHEMA_PATH, serializeLiveJsonSchema, serializeMatchJsonSchema } from "./match-schema-file.js";

for (const [path, content] of [
  [MATCH_SCHEMA_PATH, serializeMatchJsonSchema()],
  [LIVE_SCHEMA_PATH, serializeLiveJsonSchema()],
]) {
  writeFileSync(path, content);
  console.log(`Wrote ${path}`);
}
