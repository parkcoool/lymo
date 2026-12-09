import { connectDatabaseEmulator, getDatabase } from "@react-native-firebase/database";

import emulatorHost from "./emulatorHost";

const database = getDatabase();

if (emulatorHost) {
  connectDatabaseEmulator(database, emulatorHost, 9000);
}

export default database;
