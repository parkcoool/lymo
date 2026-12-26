// Register flows for local inspection without loading the model stack in Firebase handlers.
import "./config/firebase";
import { TrackSchema } from "@lymo/schemas/doc";
import { RetrieveTrackInputSchema, RetrieveTrackOutputSchema, TrackSearchSchema } from "@lymo/schemas/functions";
import { z } from "genkit";

import ai from "./config/genkit";
import "./domains/lyric";
import "./domains/notification/flows/retrieveTrackNoti/flow";
import "./domains/story/flows/generateSectionBreaks/flow";
import "./domains/story/flows/generateSectionNotes/flow";
import "./domains/story/tools/getStoryDoc";
import "./domains/track/flows/generateTrackInsight/flow";
import "./domains/track/flows/generateTrackOverview/flow";
import { retrieveTrack } from "./domains/track/flows/retrieveTrack/flow";
import { searchLRCLib, SearchLRCLibInputSchema, SearchLRCLibOutputSchema } from "./integrations/lrclib/tools/searchLRCLib";
import { searchSpotify, SearchSpotifyInputSchema, SearchSpotifyOutputSchema } from "./integrations/spotify/tools/searchSpotify";
import { getOrCreateTrack } from "./shared/tools/getOrCreateTrack";
import { getRetrieveTrackCacheDoc } from "./shared/tools/getRetrieveTrackCacheDoc";
import { getTrackDoc } from "./shared/tools/getTrackDoc";

ai.defineTool({
  name: "searchSpotify", description: "Fetch track metadata from Spotify",
  inputSchema: SearchSpotifyInputSchema, outputSchema: SearchSpotifyOutputSchema,
}, searchSpotify);
ai.defineTool({
  name: "searchLRCLib", description: "Match synchronized lyrics for a recording",
  inputSchema: SearchLRCLibInputSchema, outputSchema: SearchLRCLibOutputSchema,
}, searchLRCLib);

const track = z.object({ id: z.string(), data: TrackSchema });
ai.defineFlow({
  name: "retrieveTrack", inputSchema: RetrieveTrackInputSchema, outputSchema: RetrieveTrackOutputSchema,
}, (input) => retrieveTrack(input));
ai.defineTool({
  name: "getRetrieveTrackCacheDoc", description: "Look up a cached track ID.",
  inputSchema: TrackSearchSchema, outputSchema: z.string().nullable(),
}, (input) => getRetrieveTrackCacheDoc(input));
ai.defineTool({
  name: "getTrackDoc", description: "Read a stored track by ID or metadata.",
  inputSchema: RetrieveTrackInputSchema, outputSchema: track.nullable(),
}, (input) => getTrackDoc(input));
ai.defineTool({
  name: "getOrCreateTrack", description: "Read a stored track or resolve it from providers.",
  inputSchema: RetrieveTrackInputSchema, outputSchema: track,
}, (input) => getOrCreateTrack(input));

export { ai };
