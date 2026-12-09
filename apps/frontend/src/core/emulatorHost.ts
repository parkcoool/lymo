import { getApp } from "@react-native-firebase/app";

const emulatorHost =
  __DEV__ && getApp().options.projectId?.startsWith("demo-")
    ? (process.env.EXPO_PUBLIC_FIREBASE_EMULATOR_HOST ?? "10.0.2.2")
    : null;

export default emulatorHost;
