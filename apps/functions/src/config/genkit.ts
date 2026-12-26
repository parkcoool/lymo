import { vertexAI } from "@genkit-ai/google-genai";
import dotenv from "dotenv";
import { logger } from "firebase-functions";
import { genkit } from "genkit";
import { logger as genkitLogger } from "genkit/logging";
import { disableGenkitOTelInitialization } from "genkit/tracing";

import { isDemoFunctionsEmulator } from "./firebaseRuntime";

dotenv.config({ quiet: true });

// Genkit traces may contain the complete prompt, lyrics and model output.
// Keep only the explicit, numeric application metrics in measureGeneration.
process.env.OTEL_PROPAGATORS = "tracecontext";
process.env.ENABLE_FIREBASE_MONITORING = "false";
disableGenkitOTelInitialization();
// Provider exceptions may quote input. Never pass through SDK messages,
// metadata or exception stacks, even on timeouts and retries.
genkitLogger.init({
  ...genkitLogger.defaultLogger,
  level: "warn",
  debug() {},
  info() {},
  warn: () => logger.warn("Genkit warning"),
  error: () => logger.error("Genkit error"),
} satisfies typeof genkitLogger.defaultLogger);

// In deployed Functions, Genkit resolves ADC from the runtime service account.
const ai = genkit({
  plugins: isDemoFunctionsEmulator ? [] : [vertexAI({
    projectId: process.env.GCLOUD_PROJECT ?? process.env.GOOGLE_CLOUD_PROJECT,
    location: "global",
    apiVersion: "v1beta1",
  })],
});

export default ai;
