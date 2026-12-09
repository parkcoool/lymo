import { connectFunctionsEmulator, getFunctions } from "@react-native-firebase/functions";

import MediaInsightServiceModule from "modules/media-insight-service";

import emulatorHost from "./emulatorHost";

const functions = getFunctions(undefined, "asia-northeast3");

if (emulatorHost) {
  connectFunctionsEmulator(functions, emulatorHost, 5001);
  MediaInsightServiceModule.setDebugEmulatorHost(emulatorHost);
}

export default functions;
