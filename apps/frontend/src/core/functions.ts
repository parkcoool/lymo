import { connectFunctionsEmulator, getFunctions, httpsCallable } from "@react-native-firebase/functions";
import { AppState } from "react-native";

import MediaInsightServiceModule from "modules/media-insight-service";

import auth from "./auth";
import { createCallableRecovery } from "./callableRecovery";
import emulatorHost from "./emulatorHost";

const functions = getFunctions(undefined, "asia-northeast3");

if (emulatorHost) {
  connectFunctionsEmulator(functions, emulatorHost, 5001);
  MediaInsightServiceModule.setDebugEmulatorHost(emulatorHost);
}

const invoke = createCallableRecovery(
  () => AppState.currentState === "active" ? auth.currentUser?.uid : undefined,
  (uid) => MediaInsightServiceModule.refreshCallableCredentials(uid)
);

export function callable<Input, Output>(name: string) {
  const call = httpsCallable<Input, Output>(functions, name);
  return (input: Input, signal?: AbortSignal, ownerUid?: string) => invoke(() => call(input), signal, ownerUid);
}

// React Query may run a mutation again after a network interruption. Keep the
// original account in the local variables only, never in the callable payload.
export function userMutation<Input, Output>(name: string) {
  const send = callable<Input, Output>(name);
  return async ({ uid, input }: { uid: string; input: Input }) =>
    (await send(input, undefined, uid)).data;
}
