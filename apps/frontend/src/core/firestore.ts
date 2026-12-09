import { connectFirestoreEmulator, getFirestore } from "@react-native-firebase/firestore";

import emulatorHost from "./emulatorHost";

const firestore = getFirestore();

if (emulatorHost) {
  connectFirestoreEmulator(firestore, emulatorHost, 8080);
}

export default firestore;
