import { TrackIdSchema } from "@lymo/schemas/functions";
import { z } from "genkit";

import { spotifyClientSecret } from "@/config/secrets";
import { readJsonResponse } from "@/shared/http/readJsonResponse";
const LEGACY_SPOTIFY_CLIENT_ID = "f81a68e0a9054564b75668f7dcb3cb39";
const TokenSchema = z.object({ access_token: z.string(), expires_in: z.number().positive() });
let cachedToken: { value: string; refreshAt: number } | undefined;
let refresh: Promise<string> | undefined;
let blockedUntil = 0;

export class SpotifyUnavailable extends Error {
  constructor(readonly status: number) {
    super("Spotify catalog unavailable");
  }
}

async function checkStatus(response: Response) {
  if (response.ok) return;
  if (response.status === 403 || response.status === 429) {
    const seconds = Number(response.headers.get("retry-after"));
    const delay = Number.isFinite(seconds) && seconds > 0 ? seconds : 300;
    blockedUntil = Math.max(blockedUntil, Date.now() + delay * 1_000);
  }
  await response.body?.cancel();
  throw new SpotifyUnavailable(response.status);
}

async function refreshToken() {
  const clientId = process.env.SPOTIFY_CLIENT_ID?.trim() || LEGACY_SPOTIFY_CLIENT_ID;
  const authorization = Buffer.from(`${clientId}:${spotifyClientSecret.value()}`).toString("base64");
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { Authorization: `Basic ${authorization}` },
    body: new URLSearchParams({ grant_type: "client_credentials" }),
    signal: AbortSignal.timeout(5_000),
  });
  await checkStatus(response);

  const { access_token, expires_in } = TokenSchema.parse(await readJsonResponse(response, 16_384));
  cachedToken = { value: access_token, refreshAt: Date.now() + Math.max(0, expires_in - 30) * 1000 };
  return access_token;
}

function getAccessToken() {
  if (cachedToken && Date.now() < cachedToken.refreshAt) return Promise.resolve(cachedToken.value);

  refresh ??= refreshToken().finally(() => { refresh = undefined; });
  return refresh;
}

const SpotifyCandidateSchema = z.object({
  id: TrackIdSchema,
  name: z.string().trim().min(1).max(500),
  duration_ms: z.number().finite().positive(),
  external_ids: z.object({ isrc: z.string().nullish() }).nullish(),
  artists: z.array(z.object({ name: z.string().trim().min(1).max(500) })).min(1),
  album: z.object({
    name: z.string(),
    images: z.array(z.object({ url: z.string() })),
    release_date: z.string().optional(),
  }),
});
export type SpotifyCandidate = z.infer<typeof SpotifyCandidateSchema>;

export async function searchTracks(query: string) {
  if (Date.now() < blockedUntil) throw new SpotifyUnavailable(0);
  const url = new URL("https://api.spotify.com/v1/search");
  url.search = new URLSearchParams({ q: query, type: "track", limit: "10" }).toString();

  const search = (token: string) =>
    fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5_000),
    });

  const token = await getAccessToken();
  let response = await search(token);
  if (response.status === 401) {
    if (cachedToken?.value === token) cachedToken = undefined;
    await response.body?.cancel();
    response = await search(await getAccessToken());
  }
  await checkStatus(response);

  const payload = await readJsonResponse(response, 256_000);
  if (typeof payload !== "object" || payload === null || !("tracks" in payload)) {
    throw new Error("Missing Spotify search results");
  }
  const { tracks } = payload;
  if (typeof tracks !== "object" || tracks === null || !("items" in tracks) ||
    !Array.isArray(tracks.items) || tracks.items.length > 10) {
    throw new Error("Unexpected Spotify search results");
  }

  return tracks.items.flatMap((item: unknown) => {
    if (typeof item !== "object" || item === null ||
      !("artists" in item) || !Array.isArray(item.artists) || item.artists.length > 50 ||
      !("album" in item) || typeof item.album !== "object" || item.album === null ||
      !("images" in item.album) || !Array.isArray(item.album.images) || item.album.images.length > 50) {
      return [];
    }

    const parsed = SpotifyCandidateSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}
