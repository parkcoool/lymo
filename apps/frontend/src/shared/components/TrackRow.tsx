import { memo, type ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

import Artwork from "./Artwork";
import Glyph from "./Glyph";

interface Props {
  title: string;
  sample?: boolean;
  rank?: number;
  artists: string[];
  albumArt?: string;
  albumLabel?: string | null;
  detail?: string;
  suffix?: ReactNode;
  disabled?: boolean;
  busy?: boolean;
  onPress: () => void;
}

const TrackRow = memo(function TrackRow({ title, artists, albumLabel: album, albumArt, detail, suffix, disabled, busy, onPress, sample, rank }: Props) {
  return (
    <View style={styles.row}>
      <Pressable accessibilityRole="button" accessibilityLabel={[rank != null && rank + "위", title, ...artists, album, detail].filter(Boolean).join(", ")}
        accessibilityState={{ disabled, busy }} disabled={disabled} style={({ pressed }) => [styles.body, pressed && styles.pressed]}
        onPress={onPress}>
        {rank != null && <Text style={styles.rank}>{rank}</Text>}
        <Artwork title={title} uri={albumArt} size={54} radius={8} sample={sample} />
        <View style={styles.meta}>
          <Text style={styles.title} numberOfLines={2}>{title}</Text>
          <Text style={styles.subtitle} numberOfLines={1}>{artists.join(", ")}{album && album !== title ? " · " + album : ""}</Text>
          {detail ? <Text textBreakStrategy="balanced" style={styles.detail} numberOfLines={2}>{detail}</Text> : null}
        </View>
        {busy ? <ActivityIndicator color={colors.accent} /> :
          !suffix ? <Glyph name="next" size={18} color="#827F86" /> : null}
      </Pressable>
      {suffix}
    </View>
  );
});
export default TrackRow;
const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 2 },
  body: { flex: 1, flexDirection: "row", alignItems: "center", gap: 13, paddingVertical: 9 },
  pressed: { opacity: 0.62 },
  meta: { flex: 1, gap: 3 },
  title: { color: colors.onBackground, fontFamily: face.medium, fontSize: 16.5, lineHeight: 22, letterSpacing: -0.4 },
  subtitle: { color: colors.onBackgroundSubtle, fontFamily: face.regular, fontSize: 14, letterSpacing: -0.25, lineHeight: 19 },
  rank: { color: colors.onBackground, textAlign: "center", fontFamily: face.medium, fontSize: 15, minWidth: 19 },
  detail: { color: colors.accent, fontSize: 13, fontFamily: face.medium },
});
