import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

// Isolate module initialization from process startup, requests, network and telemetry.
const cwd = fileURLToPath(new URL("../apps/functions/", import.meta.url));
const sample = () => {
  const source = `
    const start = performance.now();
    const handlers = require("./");
    const ms = performance.now() - start;
    const modules = Object.keys(require.cache);
    console.log(JSON.stringify({
      ms, rssMiB: process.memoryUsage().rss / 2 ** 20,
      modules: modules.length, handlers: Object.keys(handlers).length,
      loadedGenkit: modules.some(file => file.includes("/node_modules/genkit/")),
    }));
  `;
  const stdout = execFileSync(process.execPath, ["-e", source], {
    cwd,
    env: { ...process.env, FUNCTIONS_EMULATOR: "true", GCLOUD_PROJECT: "benchmark-lymo" },
    encoding: "utf8",
    timeout: 30_000,
  });
  return JSON.parse(stdout.trim().split("\n").at(-1));
};

sample(); // Warm the filesystem cache, then use a fresh Node process for every sample.
const results = Array.from({ length: 9 }, sample);
const median = (key) => results.map(result => result[key]).sort((a, b) => a - b)[4];
console.log(JSON.stringify({
  node: process.version, platform: process.platform, arch: process.arch,
  samples: results.length, medianLoadMs: Math.round(median("ms")),
  medianRssMiB: Math.round(median("rssMiB")), modules: median("modules"),
  handlers: results[0].handlers, loadedGenkit: results.some(result => result.loadedGenkit),
  loadMs: results.map(result => Math.round(result.ms)),
}, null, 2));
