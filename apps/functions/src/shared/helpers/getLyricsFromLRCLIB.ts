import { searchLRCLib } from "@/integrations/lrclib";

interface GetLyricsFromLRCLIBParams {
  title: string;
  artists: string[];
  duration: number;
}

export async function getLyricsFromLRCLIB({
  title,
  artists,
  duration,
}: GetLyricsFromLRCLIBParams) {
  const firstArtists = artists.slice(0, 3);
  const candidates = new Set([...firstArtists, firstArtists.join(", "), firstArtists.join(" ")]);
  for (const artist of candidates) {
    if (!artist) continue;
    const result = await searchLRCLib({ title, artist, artists, duration });
    if (result) return result;
  }

  return null;
}
