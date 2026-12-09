// Point the four sites at the HTTPS origins in a JSON file, then rebuild.
// Usage: node scripts/retarget-peers.mjs config/origins.production.example.json
// Edit that file first. The example host names are placeholders.

import { spawnSync } from "node:child_process";
import { readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const targetPath = process.argv[2];
if (!targetPath) {
  console.error("Usage: node scripts/retarget-peers.mjs <origins.json>");
  process.exit(1);
}
const target = JSON.parse(await readFile(path.resolve(targetPath), "utf8"));
for (const key of ["comparator", "lumenboard", "northline", "harborlane"]) {
  const origin = target[key];
  if (typeof origin !== "string" || !/^https:\/\//.test(origin) || origin.endsWith("/")) {
    console.error(`${key} must be an https origin with no trailing slash.`);
    process.exit(1);
  }
}

const partners = await readFile(path.join(root, "sites/comparator/js/partners.js"), "utf8");
const currentVendors = [...partners.matchAll(/origin: "([^"]+)"/g)].map((match) => match[1]);
if (currentVendors.length !== 3) {
  console.error("Could not read the three vendor origins from partners.js.");
  process.exit(1);
}
const catalog = await readFile(path.join(root, "sites/lumenboard/js/published-catalog.js"), "utf8");
const comparator = catalog.match(/comparator_url: "([^"]+)/);
if (!comparator) {
  console.error("Could not read comparator_url from the Lumenboard catalog.");
  process.exit(1);
}
const current = {
  comparator: comparator[1].replace(/\/$/, ""),
  lumenboard: currentVendors[0],
  northline: currentVendors[1],
  harborlane: currentVendors[2],
};

const pairs = Object.keys(current)
  .map((key) => [current[key], target[key]])
  .filter(([from, to]) => from !== to)
  .sort((a, b) => b[0].length - a[0].length);

async function walk(dir, files) {
  for (const name of await readdir(dir)) {
    if (name === "runtime" || name === "node_modules") {
      continue;
    }
    const full = path.join(dir, name);
    const info = await stat(full);
    if (info.isDirectory()) {
      await walk(full, files);
    } else if (/\.(js|json|hocon|html|css|md)$/.test(name) && !name.endsWith(".network.json")) {
      files.push(full);
    }
  }
}

const files = [];
await walk(path.join(root, "sites"), files);
let changed = 0;
for (const file of files) {
  let text = await readFile(file, "utf8");
  const original = text;
  for (const [from, to] of pairs) {
    text = text.split(from).join(to);
  }
  if (text !== original) {
    await writeFile(file, text);
    changed += 1;
    console.log("updated", path.relative(root, file));
  }
}
console.log(`Updated ${changed} files. Rebuilding networks.`);
const build = spawnSync(process.execPath, [path.join(root, "scripts/build-all.mjs")], { stdio: "inherit" });
process.exit(build.status || 0);
