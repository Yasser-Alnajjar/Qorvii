// Sets the app version in package.json, src-tauri/tauri.conf.json and
// src-tauri/Cargo.toml. Takes "1.2.3" or a tag like "v1.2.3".
//
//   node scripts/set-version.mjs v1.2.3

import { readFileSync, writeFileSync } from "node:fs";

const input = process.argv[2] ?? "";
const version = input.replace(/^v/, "");

// Windows installers (MSI) accept only plain MAJOR.MINOR.PATCH numbers.
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  console.error(`Invalid version "${input}". Use a tag like v1.2.3.`);
  process.exit(1);
}

function updateJson(path) {
  const data = JSON.parse(readFileSync(path, "utf8"));
  data.version = version;
  writeFileSync(path, JSON.stringify(data, null, 2) + "\n");
}

updateJson("package.json");
updateJson("src-tauri/tauri.conf.json");

const cargoPath = "src-tauri/Cargo.toml";
const cargo = readFileSync(cargoPath, "utf8");
// The first `version = "..."` line is the one under [package].
writeFileSync(cargoPath, cargo.replace(/^version = ".*"$/m, `version = "${version}"`));

console.log(`Version set to ${version}`);
