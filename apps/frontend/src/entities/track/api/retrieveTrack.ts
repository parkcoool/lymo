import type { RetrieveTrackInput, RetrieveTrackOutput } from "@lymo/schemas/functions";

import { callable } from "@/core/functions";

const retrieveTrack = callable<RetrieveTrackInput, RetrieveTrackOutput>("retrieveTrackV2");

export default retrieveTrack;
