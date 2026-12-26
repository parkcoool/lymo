// Register all flows for the local Genkit developer UI without eagerly
// importing model clients when Firebase discovers a deployed handler.
import "./config/firebase";
import "./domains/lyric";
import "./domains/notification/flows/retrieveTrackNoti/flow";
import "./domains/story/flows/generateSectionBreaks/flow";
import "./domains/story/flows/generateSectionNotes/flow";
import "./domains/story/tools/getStoryDoc";
import "./domains/track/flows/generateTrackInsight/flow";
import "./domains/track/flows/generateTrackOverview/flow";
import "./domains/track/flows/retrieveTrack/flow";

export { default as ai } from "./config/genkit";
