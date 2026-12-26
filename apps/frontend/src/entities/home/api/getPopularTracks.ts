import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
} from "@react-native-firebase/firestore";

import firestore from "@/core/firestore";

import readTrackCards from "./readTrackCards";

export default async function getPopularTracks() {
  const trackCollectionRef = collection(firestore, "trackSummaries");
  const q = query(
    trackCollectionRef,
    orderBy("stats.favoriteCount", "desc"),
    orderBy("stats.viewCount", "desc"),
    orderBy("createdAt", "asc"),
    limit(20)
  );
  return readTrackCards((await getDocs(q)).docs);
}
