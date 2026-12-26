import type { ImageRef } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import getMetadataString from "@/entities/track/utils/getTrackDetailString";
import Artwork from "@/shared/components/Artwork";
import Skeleton from "@/shared/components/Skeleton";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

interface IntroProps {
  title?: string;
  artists?: string[];
  album?: string | null;
  image?: ImageRef;
  inline?: string;
  coverColor: string;
  publishedAt?: string | null;
  sample?: boolean;
  onDetails?: () => void;
  children?: ReactNode;
}

export default function Intro({ coverColor, sample, children, onDetails, ...track }: IntroProps) {
  const artist = track.artists?.join(", ");
  const detail = getMetadataString({ album: track.album, publishedAt: track.publishedAt });
  const { width, fontScale } = useWindowDimensions();
  const size = width / fontScale < 340 ? 64 : 85;
  return (
    <LinearGradient style={styles.wrapper} colors={[coverColor, colors.background]}>
      {track.title ? <Pressable testID="reader-album-cover" accessibilityLabel="표지에서 곡 정보 보기" accessibilityRole="button"
        disabled={!onDetails} onPress={onDetails} style={({ pressed }) => pressed && styles.pressed}>
        <Artwork sample={sample} title={track.title} image={track.image} uri={track.inline} size={size} radius={10} />
      </Pressable>
        : <Skeleton height={size} width={size} />}
      <View style={styles.info}>
        {track.title ? <Text testID="reader-track-title" accessibilityRole="header" style={styles.title} numberOfLines={3}>{track.title}</Text> :
          <Skeleton height={25} width="75%" />}
        {artist ? <Text style={styles.artist} numberOfLines={2}>{artist}</Text> : <Skeleton width="46%" opacity={0.4} />}
        {!!detail && <Text style={styles.detail} numberOfLines={1}>{detail}</Text>}
      </View>
      {children}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  wrapper: { paddingLeft: 23, paddingRight: 14, paddingTop: 12, paddingBottom: 19, flexDirection: "row", alignItems: "center", gap: 15 },
  pressed: { opacity: 0.65 },
  info: { flex: 1, gap: 3 },
  title: { fontFamily: face.bold, fontSize: 24, color: colors.white, letterSpacing: -0.7, lineHeight: 31 },
  artist: { fontSize: 16, lineHeight: 22, fontFamily: face.medium, color: "#F0ECE9", letterSpacing: -0.4 },
  detail: { fontSize: 14, lineHeight: 19, fontFamily: face.regular, color: colors.onSurfaceSubtle, letterSpacing: -0.3 },
});
