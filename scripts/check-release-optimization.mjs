// Inspect the artifact that Play analyzes. Requires unzip and Node 22.
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { resolve } from "node:path";
import { createInterface } from "node:readline";

const bundle = resolve(process.argv[2] || "apps/frontend/android/app/build/outputs/bundle/release/app-release.aab");
const unzip = (...args) => execFileSync("unzip", args, { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
const metadata = "BUNDLE-METADATA/com.android.tools";
const map = metadata + ".build.obfuscation/proguard.map";
if (!unzip("-Z1", bundle).split("\n").includes(map)) throw new Error("Release bundle lacks the R8 mapping file");
const { options, stats, version } = JSON.parse(unzip("-p", bundle, metadata + "/r8.json"));
if (!options.isShrinkingEnabled || !options.isOptimizationsEnabled || !options.isObfuscationEnabled || options.isDebugModeEnabled) {
  throw new Error("Expected release R8 shrinking, optimization and obfuscation");
}

// https://developer.android.com/topic/performance/vitals/code-optimization
for (const metric of ["Shrinking", "Optimization", "Obfuscation"]) {
  const excluded = stats["no" + metric + "Percentage"];
  if (!Number.isFinite(excluded) || excluded < 0 || excluded > 75) {
    throw new Error("Check R8 keep rules and toolchain. " + metric + " excluded percentage: " + excluded);
  }
  console.log(`R8 ${version}  ${metric} ${(100 - excluded).toFixed(2)}%`);
}

// The optimized app can fail before the first screen if these move. Stream
// the mapping so the full text never needs to be materialized in CI.
const required = new Set(["Field", "Required"].map(name => {
  const type = "expo.modules.kotlin.records." + name;
  return `${type} -> ${type}:`;
}));
const mapping = spawn("unzip", ["-p", bundle, map], { stdio: ["ignore", "pipe", "inherit"] });
const closed = once(mapping, "close");
const lines = createInterface({ input: mapping.stdout, crlfDelay: Infinity });
lines.on("line", line => required.delete(line));
const [status] = await closed;
if (status !== 0 || required.size) throw new Error("Check Expo annotation rules: " + [...required].join(", "));
console.log("Expo record annotation names preserved");
