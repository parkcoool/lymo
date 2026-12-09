import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const requireFromFrontend = createRequire(new URL("../apps/frontend/package.json", import.meta.url));
const reanimatedDir = dirname(requireFromFrontend.resolve("react-native-reanimated/package.json"));
const cmakeFile = join(reanimatedDir, "android", "CMakeLists.txt");
const original = readFileSync(cmakeFile, "utf8");
const prefabPackage = "find_package(react-native-worklets REQUIRED CONFIG)";
const prefabTarget = "react-native-worklets::worklets";

// Backport Reanimated 4.3's Prefab link while Expo SDK 54 uses Reanimated 4.1.
if (!original.includes(prefabPackage) || !original.includes(prefabTarget)) {
  const legacyImport = [
    'if(${CMAKE_BUILD_TYPE} MATCHES "Debug")',
    '  set(BUILD_TYPE "debug")',
    "else()",
    '  set(BUILD_TYPE "release")',
    "endif()",
    "",
    "add_library(worklets SHARED IMPORTED)",
    "",
    "set_target_properties(",
    "  worklets",
    "  PROPERTIES",
    "    IMPORTED_LOCATION",
    '    "${REACT_NATIVE_WORKLETS_DIR}/android/build/intermediates/cmake/${BUILD_TYPE}/obj/${ANDROID_ABI}/libworklets.so"',
    ")",
    "",
  ].join("\n");
  const legacyLink = "\n                      worklets)";
  const packageAnchor = "find_package(ReactAndroid REQUIRED CONFIG)";

  if (!original.includes(legacyImport) || !original.includes(legacyLink) || !original.includes(packageAnchor)) {
    throw new Error("Reanimated's Android Worklets setup changed. Review the Prefab backport in scripts/use-worklets-prefab.mjs.");
  }
  const patched = original
    .replace(packageAnchor, `${packageAnchor}\n${prefabPackage}`)
    .replace(legacyImport, "")
    .replace(legacyLink, `\n                      ${prefabTarget})`);
  writeFileSync(cmakeFile, patched);
}
