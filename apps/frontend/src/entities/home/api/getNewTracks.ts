import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
} from "@react-native-firebase/firestore";

import firestore from "@/core/firestore";

import readTrackCards from "./readTrackCards";

export default async function getNewTracks() {
  const trackCollectionRef = collection(firestore, "trackSummaries");
  const q = query(trackCollectionRef, orderBy("createdAt", "desc"), limit(10));
  return readTrackCards((await getDocs(q)).docs);
}
