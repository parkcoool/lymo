// Inspect the artifact that Play analyzes. Requires unzip and Node 22.
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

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
