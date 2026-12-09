import { enableFirebaseTelemetry } from "@genkit-ai/firebase";
import { googleAI, vertexAI } from "@genkit-ai/google-genai";
import dotenv from "dotenv";
import { genkit } from "genkit";

import { isDemoFunctionsEmulator } from "./firebaseRuntime";

dotenv.config();

// Keep Cloud Trace collection without accepting legacy trace header formats.
process.env.OTEL_PROPAGATORS = "tracecontext";
if (isDemoFunctionsEmulator) process.env.ENABLE_FIREBASE_MONITORING = "false";

const ai = genkit({
  plugins: isDemoFunctionsEmulator ? [] : [
    googleAI(),
    ...(process.env.VERTEX_AI_KEY ? [vertexAI({ apiKey: process.env.VERTEX_AI_KEY })] : []),
  ],
});
if (process.env.FUNCTIONS_EMULATOR !== "true") enableFirebaseTelemetry();

export default ai;
