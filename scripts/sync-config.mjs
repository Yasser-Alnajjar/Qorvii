// Copies the common settings from app.config.json (the one place to edit) into
// package.json, src-tauri/tauri.conf.json and src-tauri/Cargo.toml.
//
//   node scripts/sync-config.mjs           write the files
//   node scripts/sync-config.mjs --check   fail if any file is out of date

import { readFileSync, writeFileSync } from "node:fs";

const check = process.argv.includes("--check");
const cfg = JSON.parse(readFileSync("app.config.json", "utf8"));

// Windows installers (MSI) accept only plain MAJOR.MINOR.PATCH numbers.
if (!/^\d+\.\d+\.\d+$/.test(cfg.version)) {
  console.error(`app.config.json: invalid version "${cfg.version}". Use 1.2.3.`);
  process.exit(1);
}

const stale = [];
function write(path, next) {
  if (readFileSync(path, "utf8") === next) return;
  stale.push(path);
  if (!check) writeFileSync(path, next);
}

function json(path, edit) {
  const data = JSON.parse(readFileSync(path, "utf8"));
  edit(data);
  write(path, JSON.stringify(data, null, 2) + "\n");
}

json("package.json", (d) => {
  d.version = cfg.version;
});

json("src-tauri/tauri.conf.json", (d) => {
  d.productName = cfg.productName;
  d.version = cfg.version;
  d.identifier = cfg.identifier;
  for (const w of d.app.windows) w.title = cfg.productName;
});

// Only the [package] section; dependency lines also have `version = `.
const cargoPath = "src-tauri/Cargo.toml";
const cargo = readFileSync(cargoPath, "utf8").replace(
  /^\[package\][\s\S]*?(?=^\[)/m,
  (pkg) =>
    pkg
      .replace(/^version = ".*"$/m, `version = "${cfg.version}"`)
      .replace(/^description = ".*"$/m, `description = ${JSON.stringify(cfg.description)}`)
      .replace(/^authors = .*$/m, `authors = [${JSON.stringify(cfg.author)}]`),
);
write(cargoPath, cargo);

if (check && stale.length) {
  console.error(`Out of date with app.config.json: ${stale.join(", ")}\nRun: npm run sync-config`);
  process.exit(1);
}
console.log(stale.length ? `Synced ${stale.join(", ")}` : "Already in sync");
