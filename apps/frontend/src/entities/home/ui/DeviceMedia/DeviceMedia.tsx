import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import getMetadataString from "@/entities/track/utils/getTrackDetailString";
import { suggestSearch } from "@/features/search/searchDraft";
import { albumPalette } from "@/shared/components/Artwork";
import Glyph from "@/shared/components/Glyph";
import ScreenTitle from "@/shared/components/ScreenTitle";
import { Sleeve } from "@/shared/components/Vinyl";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";
import useDominantColorQuery from "@/shared/hooks/useDominantColorQuery";
import { useSyncStore } from "@/shared/models/syncStore";
import type { DeviceMedia as DeviceMediaType } from "@/shared/types/DeviceMedia";
import mixColors from "@/shared/utils/mixColors";

interface DeviceMediaProps {
  deviceMedia: DeviceMediaType;
  onConnect: () => void;
  connectDisabled: boolean;
}

export default function DeviceMedia({ deviceMedia: media, onConnect, connectDisabled }: DeviceMediaProps) {
  const { isSynced, setIsSynced } = useSyncStore();
  const { width, height } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  const size = Math.round(Math.min(width * 0.46, height * 0.245, 240));
  const disabled = !media.manualOnly && !isSynced && connectDisabled;
  const label = media.manualOnly ? "제목으로 직접 검색" : isSynced ? "감상하기" : "기기와 연동하기";
  const [, shade] = albumPalette(media.title);
  const { data: dominant } = useDominantColorQuery(media.albumArtBase64, shade);
  const wash = mixColors([dominant || shade, "#0F0D1455"]);
  const open = media.manualOnly ? () => {
    suggestSearch(media.title);
    router.push("/search");
  } : isSynced ? () => router.push({ pathname: "/player", params: { source: "device" } }) : onConnect;
  return (
    <View style={{ paddingTop: top }}>
      <LinearGradient colors={[wash, wash, colors.background]} locations={[0, 0.25, 0.945]}
        style={StyleSheet.absoluteFill} />
      <LinearGradient colors={["#0E0E10E6", "#0E0E1000"]} start={[0, 0]} end={[1, 0.25]}
        style={StyleSheet.absoluteFill} />
      <ScreenTitle />
      <View style={styles.hero}>
        <Pressable style={({ pressed }) => [styles.art, pressed && styles.pressed]}
          accessible={false} disabled={disabled} onPress={open}>
          <Sleeve size={size} title={media.title} uri={media.albumArtBase64} />
        </Pressable>
        <View style={styles.status}>
          <Glyph name="wave" weight={2.3} size={18} color={colors.accent} />
          <Text style={styles.caption}>{media.manualOnly ? "가수 정보 없음" : isSynced ? "기기와 연동 중" : "지금 듣는 곡"}</Text>
        </View>
        <Text style={styles.title} numberOfLines={2} accessibilityRole="header">{media.title}</Text>
        <Text style={styles.artist} numberOfLines={2}>{getMetadataString(media)}</Text>
        <View style={styles.footer}>
          <Pressable accessibilityRole="button" accessibilityLabel={label}
            accessibilityState={{ disabled, busy: disabled }} disabled={disabled}
            style={({ pressed }) => [styles.button, (pressed || disabled) && styles.pressed]}
            onPress={open}>
            <Glyph name={media.manualOnly ? "search" : isSynced ? "details" : "headphones"} size={19} color="#191617" weight={2.2} />
            <Text style={styles.buttonText}>{disabled ? "설정 확인 중" : label}</Text>
          </Pressable>
          {isSynced && <Pressable accessibilityRole="button" accessibilityLabel="연동 해제하기"
            style={styles.disconnect} onPress={() => setIsSynced(false)}>
            <Text style={styles.off}>연동 해제</Text>
          </Pressable>}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { marginHorizontal: 23, paddingTop: 12, paddingBottom: 14, alignItems: "center" },
  art: { marginBottom: 22 },
  status: { flexDirection: "row", alignItems: "center", gap: 6 },
  caption: { color: colors.accent, fontSize: 14, fontFamily: face.medium, letterSpacing: -0.4 },
  title: { color: colors.white, fontSize: 28, fontFamily: face.bold, textAlign: "center", letterSpacing: -0.75, marginTop: 5, lineHeight: 35 },
  artist: { color: "#C6C3C8", fontSize: 15, lineHeight: 22, marginTop: 3, textAlign: "center", fontFamily: face.regular, letterSpacing: -0.3 },
  footer: { flexDirection: "row", flexWrap: "wrap", gap: 9, marginTop: 18, alignItems: "center", justifyContent: "center" },
  button: { gap: 9, flexDirection: "row", backgroundColor: "#FFF9F0", borderRadius: 30, alignItems: "center",
    justifyContent: "center", minHeight: 46, paddingHorizontal: 22, paddingVertical: 11 },
  pressed: { opacity: 0.64 },
  buttonText: { color: "#191617", fontFamily: face.bold, fontSize: 15, letterSpacing: -0.4 },
  disconnect: { paddingHorizontal: 16, justifyContent: "center", minHeight: 46, backgroundColor: colors.surface, borderRadius: 26 },
  off: { fontSize: 14, color: colors.onSurfaceSubtle, fontFamily: face.medium, letterSpacing: -0.3 },
});
