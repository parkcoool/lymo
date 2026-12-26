import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { memo, type ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/shared/constants/colors";

import Artwork from "./Artwork";

interface Props {
  title: string;
  artists: string[];
  albumArt?: string;
  detail?: string;
  suffix?: ReactNode;
  disabled?: boolean;
  busy?: boolean;
  onPress: () => void;
}

const TrackRow = memo(function TrackRow({ title, artists, albumArt, detail, suffix, disabled, busy, onPress }: Props) {
  return (
    <View style={styles.row}>
      <Pressable accessibilityRole="button" accessibilityLabel={[title, ...artists, detail].filter(Boolean).join(", ")}
        accessibilityState={{ disabled, busy }} disabled={disabled} style={({ pressed }) => [styles.body, pressed && styles.pressed]}
        onPress={onPress}>
        <Artwork title={title} uri={albumArt} size={52} radius={10} />
        <View style={styles.meta}>
          <Text style={styles.title} numberOfLines={2}>{title}</Text>
          <Text style={styles.subtitle} numberOfLines={1}>{artists.join(", ")}</Text>
          {detail ? <Text style={styles.detail} numberOfLines={2}>{detail}</Text> : null}
        </View>
        {busy ? <ActivityIndicator color={colors.accent} /> :
          !suffix ? <MaterialIcons name="chevron-right" size={22} color={colors.onBackgroundSubtle} /> : null}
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
  title: { color: colors.onBackground, fontWeight: "700", fontSize: 16, letterSpacing: -0.25 },
  subtitle: { color: colors.onBackgroundSubtle, fontSize: 14 },
  detail: { color: colors.accent, fontSize: 12, fontWeight: "500" },
});
