import type { Track } from "@lymo/schemas/doc";
import type { ImageRef } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions } from "react-native";

import { useReadingSheet } from "@/entities/activity/ReadingActivity";
import Overview from "@/entities/player/ui/Overview";
import type { PlayableStory } from "@/entities/story/utils/storyPresentation";
import getMetadataString from "@/entities/track/utils/getTrackDetailString";
import Glyph from "@/shared/components/Glyph";
import Sheet from "@/shared/components/Sheet";
import { Sleeve } from "@/shared/components/Vinyl";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

interface Props {
  track: Track;
  story?: PlayableStory;
  image?: ImageRef;
  uri?: string;
  tint: string;
  ready: boolean;
  sample: boolean;
  onClose: () => void;
  onSearch: () => void;
  fallbackAlbum?: string | null;
  onReport?: () => void;
}

export default function TrackNotes({ track, story, image, uri, tint, ready, sample, onClose, onSearch, fallbackAlbum, onReport }: Props) {
  const { width, height, fontScale } = useWindowDimensions();
  const size = Math.min(180, Math.round(width * 0.4), Math.round(height * 0.2));
  const serif = fontScale <= 1.25 && /^[\p{Script=Latin}\s\p{P}\p{N}]+$/u.test(track.title);
  const album = getMetadataString({ album: track.album ?? fallbackAlbum, publishedAt: track.publishedAt });
  const info = story?.data;
  useReadingSheet(!!info?.overview?.trim());
  return <Sheet title="곡 정보" onClose={onClose}>
    <ScrollView contentContainerStyle={styles.content}>
      <LinearGradient colors={[colors.surface, tint, colors.surface]} style={styles.cover}>
        <Sleeve size={size} title={track.title} sample={sample} uri={uri} image={image} />
        <Text accessibilityRole="header" style={[styles.title, serif && styles.serif]}>{track.title}</Text>
        <Text style={styles.artist}>{track.artists.join(", ")}</Text>
        {!!album && <Text style={styles.album}>{album}</Text>}
      </LinearGradient>
      <Overview overview={info?.overview} ai={info?.userId === "bot"} ready={ready}
        facts={info?.generation?.overview?.groundedFacts} initiallyExpanded />
      {onReport && !!info?.overview?.trim() && <Pressable accessibilityRole="button" onPress={onReport}
        style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
        <Glyph name="flag" color={colors.onSurfaceSubtle} size={16} />
        <Text style={[styles.label, styles.report]}>곡 이야기 신고</Text>
      </Pressable>}
      {!sample && <Pressable style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        accessibilityRole="button" onPress={onSearch}>
        <Glyph name="search" color={colors.accent} size={18} />
        <Text style={styles.label}>다른 버전 찾기</Text>
      </Pressable>}
    </ScrollView>
  </Sheet>;
}

const styles = StyleSheet.create({
  content: { paddingBottom: 14 },
  cover: { paddingTop: 10, paddingHorizontal: 23, alignItems: "center" },
  title: { textAlign: "center", color: colors.onSurface, marginTop: 19, fontFamily: face.bold, fontSize: 25, letterSpacing: -0.65, lineHeight: 33 },
  serif: { fontFamily: face.serif, fontSize: 36, letterSpacing: -0.45, lineHeight: 42 },
  artist: { textAlign: "center", color: colors.onSurface, marginTop: 5, fontFamily: face.medium, fontSize: 16, lineHeight: 23 },
  album: { textAlign: "center", color: colors.onSurfaceSubtle, marginTop: 2, fontFamily: face.regular, fontSize: 14, lineHeight: 21 },
  action: { alignSelf: "flex-start", marginTop: 11, minHeight: 48, paddingHorizontal: 23, flexDirection: "row", alignItems: "center", gap: 7 },
  label: { color: colors.accent, fontFamily: face.medium, fontSize: 15 },
  report: { color: colors.onSurfaceSubtle, fontSize: 14 },
  pressed: { opacity: 0.6 },
});
