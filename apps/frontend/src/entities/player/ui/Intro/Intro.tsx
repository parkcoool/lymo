import { LinearGradient } from "expo-linear-gradient";
import { Image, StyleSheet, Text, View } from "react-native";

import getMetadataString from "@/entities/track/utils/getTrackDetailString";
import Artwork from "@/shared/components/Artwork";
import Skeleton from "@/shared/components/Skeleton";
import { colors } from "@/shared/constants/colors";

interface IntroProps {
  title?: string;
  artists?: string[];
  album?: string | null;
  albumArt?: string;
  coverColor: string;
  publishedAt?: string | null;
  sample?: boolean;
}

export default function Intro({ coverColor, sample, ...track }: IntroProps) {
  const artist = track.artists?.join(", ");
  const detail = getMetadataString({ album: track.album, publishedAt: track.publishedAt });
  return (
    <LinearGradient style={styles.wrapper} colors={[coverColor, colors.background]}>
      {sample ? <Image source={require("../../../../../assets/sample-moon.jpg")} style={styles.art} /> :
        <Artwork title={track.title ?? "Lymo"} uri={track.albumArt} size={94} radius={15} />}
      <View style={styles.info}>
        {track.title ? <Text accessibilityRole="header" style={styles.title} numberOfLines={3}>{track.title}</Text> :
          <Skeleton height={25} width="75%" />}
        {artist ? <Text style={styles.artist} numberOfLines={2}>{artist}</Text> : <Skeleton width="46%" opacity={0.4} />}
        {!!detail && <Text style={styles.detail} numberOfLines={2}>{detail}</Text>}
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  wrapper: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 6, flexDirection: "row", alignItems: "center", gap: 17 },
  art: { width: 94, height: 94, borderRadius: 15 },
  info: { flex: 1, gap: 5 },
  title: { fontSize: 23, fontWeight: "800", color: colors.white, letterSpacing: -0.45, lineHeight: 29 },
  artist: { fontSize: 16, lineHeight: 22, fontWeight: "600", color: colors.onSurface },
  detail: { fontSize: 14, lineHeight: 20, color: colors.onSurfaceSubtle },
});
