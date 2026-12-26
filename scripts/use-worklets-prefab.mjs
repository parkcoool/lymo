import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const requireFromApp = createRequire(new URL("../apps/frontend/package.json", import.meta.url));
const packageDir = dirname(requireFromApp.resolve("react-native-reanimated/package.json"));
const file = join(packageDir, "android", "CMakeLists.txt");
const source = readFileSync(file, "utf8");

// Reanimated 4.1 looks in an optional AGP output. The Worklets Prefab package
// always contains the library, even when CMake sees a headers-only target.
const legacy = 'intermediates/cmake/${BUILD_TYPE}/obj/${ANDROID_ABI}/libworklets.so';
const prefab = 'intermediates/prefab_package/${BUILD_TYPE}/prefab/modules/worklets/libs/android.${ANDROID_ABI}/libworklets.so';
if (!source.includes(prefab)) {
  if (!source.includes(legacy)) {
    throw new Error("Review the Worklets link for this Reanimated version. Reinstall with npm ci after upgrading.");
  }
  writeFileSync(file, source.replace(legacy, prefab));
}
