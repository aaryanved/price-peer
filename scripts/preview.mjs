// Serve the four sites on one machine, each on its own origin.
// Binding to :: with IPv4 dual-stack lets localhost, 127.0.0.1, [::1],
// and pricepeer.localhost all reach the right port.

import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const serve = path.join(root, "tools/agentify-website/scripts/serve_site.mjs");
const sites = [
  ["sites/comparator", "8080", "pricepeer.localhost"],
  ["sites/lumenboard", "8081", "localhost"],
  ["sites/northline", "8082", "127.0.0.1"],
  ["sites/harborlane", "8083", "[::1]"],
];

const children = [];
for (const [folder, port, openAs] of sites) {
  const child = spawn(process.execPath, [
    serve,
    path.join(root, folder),
    "--host",
    "::",
    "--port",
    port,
    "--open-as",
    openAs,
  ], { stdio: "inherit" });
  children.push(child);
}

function stop() {
  for (const child of children) {
    child.kill("SIGINT");
  }
  process.exit(0);
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);
