export const isDemoFunctionsEmulator =
  process.env.FUNCTIONS_EMULATOR === "true" &&
  Boolean((process.env.GCLOUD_PROJECT ?? process.env.GOOGLE_CLOUD_PROJECT)?.startsWith("demo-"));
