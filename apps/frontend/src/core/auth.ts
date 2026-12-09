import { connectAuthEmulator, getAuth } from "@react-native-firebase/auth";

import emulatorHost from "./emulatorHost";

const auth = getAuth();

if (emulatorHost) {
  connectAuthEmulator(auth, `http://${emulatorHost}:9099`);
}

export default auth;
