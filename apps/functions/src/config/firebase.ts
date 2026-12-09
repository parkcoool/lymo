import * as admin from "firebase-admin";
import { setGlobalOptions } from "firebase-functions";

const projectId = process.env.GCLOUD_PROJECT ?? process.env.GOOGLE_CLOUD_PROJECT;
const databaseURL = process.env.LYMO_DATABASE_URL ??
  (process.env.FIREBASE_DATABASE_EMULATOR_HOST && projectId
    ? `https://${projectId}-default-rtdb.firebaseio.com`
    : undefined);

admin.initializeApp(databaseURL ? { databaseURL, projectId } : undefined);

setGlobalOptions({ maxInstances: 10, region: "asia-northeast3" });

export default admin;
