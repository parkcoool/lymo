import { LinearGradient } from "expo-linear-gradient";
import { memo, useState } from "react";
import { Image, StyleSheet, View } from "react-native";

import Logo from "./Logo";

const palettes = [
  ["#C97561", "#763B65", "#311C42"],
  ["#67B9AB", "#1F757E", "#14283A"],
  ["#D6A151", "#A55549", "#512743"],
  ["#AE94F5", "#6355AF", "#262244"],
  ["#829FE1", "#455AA2", "#233453"],
  ["#A0B95F", "#387456", "#172F39"],
] as const;

export function albumPalette(title: string) {
  let index = 0;
  for (let i = 0; i < title.length; i++) index = (index * 31 + title.charCodeAt(i)) >>> 0;
  return palettes[index % palettes.length];
}

// The same fallback artwork follows a track through the app. Failed remote
// covers never leave an empty rectangle or a stale image from another track.
const Artwork = memo(function Artwork({ title, uri, size, radius = 12 }: {
  title: string; uri?: string | null; size?: number; radius?: number;
}) {
  const [failed, setFailed] = useState<string>();
  const source = uri?.trim();
  const isImage = source && source !== failed && /^(https:\/\/|data:image\/|file:\/\/|asset:\/)/i.test(source);
  return (
    <View style={[styles.frame, size ? { width: size, height: size } : StyleSheet.absoluteFill, { borderRadius: radius }]}>
      {isImage ? (
        <Image source={{ uri: source }} resizeMode="cover" style={StyleSheet.absoluteFill}
          onError={() => setFailed(source)} accessible={false} />
      ) : (
        <LinearGradient colors={albumPalette(title)} style={styles.gradient} start={{ x: 0.15, y: 0 }} end={{ x: 1, y: 1 }}>
          <View style={styles.rings}><Logo fill="#FFFFFF80" /></View>
        </LinearGradient>
      )}
    </View>
  );
});
export default Artwork;
const styles = StyleSheet.create({
  frame: { backgroundColor: "#252735", overflow: "hidden" },
  gradient: { flex: 1, justifyContent: "center", alignItems: "center" },
  rings: { width: "82%", height: "82%", opacity: 0.76, transform: [{ rotate: "28deg" }] },
});
