import { doc, getDoc } from "@react-native-firebase/firestore";

import firestore from "@/core/firestore";

import { readTrack } from "./readPlayerDocument";

export default async function getTrackById(trackId: string) {
  const snapshot = await getDoc(doc(firestore, "tracks", trackId));
  return snapshot.exists() ? readTrack(snapshot.data()) : null;
}
