import { enableFirebaseTelemetry } from "@genkit-ai/firebase";
import { vertexAI } from "@genkit-ai/google-genai";
import dotenv from "dotenv";
import { genkit } from "genkit";

import { isDemoFunctionsEmulator } from "./firebaseRuntime";

dotenv.config();

// Keep Cloud Trace collection without accepting legacy trace header formats.
process.env.OTEL_PROPAGATORS = "tracecontext";
if (isDemoFunctionsEmulator) process.env.ENABLE_FIREBASE_MONITORING = "false";

// In deployed Functions, Genkit resolves ADC from the runtime service account.
const ai = genkit({
  plugins: isDemoFunctionsEmulator ? [] : [vertexAI({
    projectId: process.env.GCLOUD_PROJECT ?? process.env.GOOGLE_CLOUD_PROJECT,
    location: "global",
    apiVersion: "v1beta1",
  })],
});
if (process.env.FUNCTIONS_EMULATOR !== "true") enableFirebaseTelemetry();

export default ai;
