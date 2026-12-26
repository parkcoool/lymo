import { TrackSchema } from "@lymo/schemas/doc";
import { doc, getDoc } from "@react-native-firebase/firestore";

import firestore from "@/core/firestore";

export default async function getTrackById(trackId: string) {
  const snapshot = await getDoc(doc(firestore, "tracks", trackId));
  return snapshot.exists() ? TrackSchema.parse(snapshot.data()) : null;
}
