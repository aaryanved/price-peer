// Rebuild every site's published network from its HOCON source.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const build = path.join(root, "tools/agentify-website/scripts/build_network.mjs");
const sites = [
  ["sites/lumenboard/lumenboard_pricing.hocon", "sites/lumenboard/agent-manifest.json"],
  ["sites/northline/northline_pricing.hocon", "sites/northline/agent-manifest.json"],
  ["sites/harborlane/harborlane_pricing.hocon", "sites/harborlane/agent-manifest.json"],
  ["sites/comparator/price_peer.hocon", "sites/comparator/agent-manifest.json"],
];

let failed = 0;
for (const [hocon, manifest] of sites) {
  const result = spawnSync(process.execPath, [
    build,
    path.join(root, hocon),
    "--manifest",
    path.join(root, manifest),
  ], { stdio: "inherit" });
  if (result.status !== 0) {
    failed = result.status || 1;
  }
}
process.exit(failed);
