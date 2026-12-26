import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";

import getMetadataString from "@/entities/track/utils/getTrackDetailString";
import Artwork, { albumPalette } from "@/shared/components/Artwork";
import { colors } from "@/shared/constants/colors";
import { useSyncStore } from "@/shared/models/syncStore";
import type { DeviceMedia as DeviceMediaType } from "@/shared/types/DeviceMedia";

interface DeviceMediaProps {
  deviceMedia: DeviceMediaType;
  onConnect: () => void;
  connectDisabled: boolean;
}

export default function DeviceMedia({ deviceMedia: media, onConnect, connectDisabled }: DeviceMediaProps) {
  const { isSynced, setIsSynced } = useSyncStore();
  const disabled = !isSynced && connectDisabled;
  const label = isSynced ? "감상하기" : "기기와 연동하기";
  const [, shade, base] = albumPalette(media.title);
  return (
    <LinearGradient colors={[shade, base]} start={[0, 0]} end={[0.86, 1]} style={styles.hero}>
      <LinearGradient colors={["#14151B55", "#14151B99"]} style={StyleSheet.absoluteFill} />
      <View style={styles.meta}>
        <Artwork title={media.title} uri={media.albumArtBase64} size={88} radius={15} />
        <View style={styles.body}>
          <View style={styles.status}>
            <MaterialIcons name="graphic-eq" size={17} color={colors.accent} />
            <Text style={styles.caption}>{isSynced ? "기기와 연동 중" : "기기에서 재생 중"}</Text>
          </View>
          <Text style={styles.title} numberOfLines={2}>{media.title}</Text>
          <Text style={styles.artist} numberOfLines={2}>{getMetadataString(media)}</Text>
        </View>
      </View>
      <View style={styles.footer}>
        <Pressable accessibilityRole="button" accessibilityLabel={label}
          accessibilityState={{ disabled, busy: disabled }} disabled={disabled}
          style={({ pressed }) => [styles.button, (pressed || disabled) && styles.pressed]}
          onPress={isSynced ? () => router.push({ pathname: "/player", params: { source: "device" } }) : onConnect}>
          <MaterialIcons name={isSynced ? "music-note" : "sync"} size={20} color={colors.accentInk} />
          <Text style={styles.buttonText}>{disabled ? "설정 확인 중" : label}</Text>
        </Pressable>
        {isSynced && <Pressable accessibilityRole="button" accessibilityLabel="연동 해제하기"
          style={styles.disconnect} onPress={() => setIsSynced(false)}>
          <Text style={styles.off}>연동 해제</Text>
        </Pressable>}
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  hero: { padding: 18, borderRadius: 22, overflow: "hidden", gap: 18 },
  meta: { flexDirection: "row", alignItems: "center", gap: 16 },
  body: { gap: 4, flex: 1 },
  status: { flexDirection: "row", alignItems: "center", gap: 5 },
  caption: { color: colors.accent, fontSize: 13, fontWeight: "600" },
  title: { color: colors.white, fontSize: 22, fontWeight: "800", letterSpacing: -0.4 },
  artist: { color: "#E3DFEB", fontSize: 14, lineHeight: 20 },
  footer: { flexDirection: "row", flexWrap: "wrap", gap: 10, alignItems: "center" },
  button: { flexGrow: 1, gap: 8, flexDirection: "row", backgroundColor: colors.accent, borderRadius: 16, alignItems: "center",
    justifyContent: "center", minHeight: 47, paddingHorizontal: 14, paddingVertical: 10 },
  pressed: { opacity: 0.6 },
  buttonText: { color: colors.accentInk, fontWeight: "700", fontSize: 16 },
  disconnect: { backgroundColor: "#FFFFFF1D", borderRadius: 16, paddingHorizontal: 18, justifyContent: "center", minHeight: 47 },
  off: { fontSize: 15, color: colors.white, fontWeight: "600" },
});
