// Sets the app version in app.config.json, then syncs it everywhere.
// Takes "1.2.3" or a tag like "v1.2.3".
//
//   node scripts/set-version.mjs v1.2.3

import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const input = process.argv[2] ?? "";
const version = input.replace(/^v/, "");

if (!/^\d+\.\d+\.\d+$/.test(version)) {
  console.error(`Invalid version "${input}". Use a tag like v1.2.3.`);
  process.exit(1);
}

const cfg = JSON.parse(readFileSync("app.config.json", "utf8"));
cfg.version = version;
writeFileSync("app.config.json", JSON.stringify(cfg, null, 2) + "\n");

execFileSync("node", ["scripts/sync-config.mjs"], { stdio: "inherit" });
console.log(`Version set to ${version}`);
