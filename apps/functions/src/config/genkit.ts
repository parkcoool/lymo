import { vertexAI } from "@genkit-ai/google-genai";
import { INVALID_SPAN_CONTEXT, trace } from "@opentelemetry/api";
import dotenv from "dotenv";
import { logger } from "firebase-functions";
import { genkit } from "genkit";
import { logger as genkitLogger } from "genkit/logging";
import { configureInstrumentation, disableGenkitOTelInitialization, setTelemetryServerUrl } from "genkit/tracing";

import { isDemoFunctionsEmulator } from "./firebaseRuntime";

dotenv.config({ quiet: true });

// Genkit traces may contain the complete prompt, lyrics and model output.
// Keep only the explicit, numeric application metrics in measureGeneration.
process.env.OTEL_PROPAGATORS = "tracecontext";
process.env.ENABLE_FIREBASE_MONITORING = "false";
disableGenkitOTelInitialization();
// Genkit also has a direct exporter and can reuse a host's global OTel
// providers. Allow the inspector only in an explicit local Genkit session.
if (process.env.GENKIT_ENV !== "dev" || process.env.K_SERVICE || process.env.FUNCTION_TARGET) {
  process.env.GENKIT_ENV = "prod";
  process.env.GENKIT_REFLECTION_ENABLED = "false";
  delete process.env.GENKIT_TELEMETRY_SERVER;
  setTelemetryServerUrl("");
  configureInstrumentation({
    runInNewSpan: (_info, next) => next(trace.wrapSpanContext(INVALID_SPAN_CONTEXT), {
      traceId: "", spanId: "", setMetadata() {},
    }),
  });
}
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
