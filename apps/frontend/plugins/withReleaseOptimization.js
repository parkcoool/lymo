// Expo SDK 54 generates the native project for both EAS and local builds.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { AndroidConfig, withAppBuildGradle, withGradleProperties, withProjectBuildGradle } = require("expo/config-plugins");

module.exports = function withReleaseOptimization(config) {
  config = withGradleProperties(config, mod => {
    for (const key of ["android.enableMinifyInReleaseBuilds", "android.enableShrinkResourcesInReleaseBuilds"]) {
      AndroidConfig.BuildProperties.updateAndroidBuildProperty(mod.modResults, key, "true");
    }
    // A full build including native lint exhausted this template’s 512 MiB metaspace.
    const vm = mod.modResults.find(p => p.type === "property" && p.key === "org.gradle.jvmargs");
    if (vm?.value === "-Xmx2048m -XX:MaxMetaspaceSize=512m") {
      vm.value = "-Xmx3072m -XX:MaxMetaspaceSize=1024m";
    }
    return mod;
  });
  // The 8.11.0 toolchain can overflow the stats in the bundle's r8.json.
  // Set a patch-level floor on the unversioned dependency in this template.
  config = withProjectBuildGradle(config, mod => {
    mod.modResults.contents = mod.modResults.contents.replace(
      "classpath('com.android.tools.build:gradle')",
      "classpath('com.android.tools.build:gradle:8.11.2')"
    );
    return mod;
  });
  return withAppBuildGradle(config, mod => {
    // The template uses proguard-android.txt which sets -dontoptimize.
    mod.modResults.contents = mod.modResults.contents.replace(
      /getDefaultProguardFile\((['"])proguard-android\.txt\1\)/,
      'getDefaultProguardFile("proguard-android-optimize.txt")'
    );
    const extra = "../../config/expo-records.pro";
    if (!mod.modResults.contents.includes(extra)) {
      mod.modResults.contents = mod.modResults.contents.replace(
        /(proguardFiles\s+getDefaultProguardFile\(["']proguard-android-optimize\.txt["']\))/,
        `$1, "${extra}"`
      );
    }
    if (!mod.modResults.contents.includes(extra) || !mod.modResults.contents.includes("proguard-android-optimize.txt")) {
      throw new Error("Review the Android release optimizer after changing the Expo template.");
    }
    return mod;
  });
};
