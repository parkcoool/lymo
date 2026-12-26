import { ExpoConfig, ConfigContext } from "expo/config";

import { version } from "./package.json";

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,

  name: "Lymo",
  version,
  slug: "lymoapp",
  owner: "parkcool",
  scheme: "lymoapp",
  platforms: ["android"],
  userInterfaceStyle: "dark",
  backgroundColor: "#0E0E10",
  primaryColor: "#FFA078",
  icon: "./assets/icon.png",
  splash: {
    backgroundColor: "#0E0E10",
    image: "./assets/splash-image.png",
    resizeMode: "contain",
  },
  android: {
    package: "com.parkcool.lymoapp",
    allowBackup: false,
    adaptiveIcon: {
      foregroundImage: "./assets/icon-foreground.png",
      monochromeImage: "./assets/icon-foreground.png",
      backgroundImage: "./assets/icon-background.png",
      backgroundColor: "#0E0E10",
    },
    permissions: [
      "INTERNET",
      "VIBRATE",
      "POST_NOTIFICATIONS",
    ],
    blockedPermissions: [
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.SYSTEM_ALERT_WINDOW",
    ],
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON ?? "./google-services.json",
  },

  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
  plugins: [
    "@react-native-firebase/app",
    "@react-native-firebase/auth",
    "./plugins/withReleaseOptimization",
  ],
  extra: {
    eas: {
      projectId: "55ac0c16-e58f-4a88-9f6a-ea3d402061df",
    },
  },
});
