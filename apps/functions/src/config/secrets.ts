import { defineSecret } from "firebase-functions/params";

export const spotifyClientSecret = defineSecret("SPOTIFY_CLIENT_SECRET");
export const geminiApiKey = defineSecret("GEMINI_API_KEY");
export const vertexAiKey = defineSecret("VERTEX_AI_KEY");
