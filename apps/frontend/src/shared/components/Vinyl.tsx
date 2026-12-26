import type { ImageRef } from "expo-image";
import { memo, useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Stop } from "react-native-svg";

import { colors } from "@/shared/constants/colors";

import Artwork from "./Artwork";

// Static grooves and specular reflections. No animation loop runs while music plays.
const Vinyl = memo(function Vinyl({ size, color = colors.accent }: { size: number; color?: string }) {
  return <Svg width={size} height={size} viewBox="0 0 200 200" accessible={false}>
    <Defs>
      <RadialGradient id="record" cx="50%" cy="50%" r="50%">
        <Stop offset="0" stopColor="#222228" />
        <Stop offset="0.49" stopColor="#08080B" />
        <Stop offset="0.89" stopColor="#19191C" />
        <Stop offset="0.96" stopColor="#0E0E11" />
        <Stop offset="1" stopColor="#020205" />
      </RadialGradient>
      <LinearGradient id="light" x1="0" y1="0" x2="1" y2="1">
        <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.05" />
        <Stop offset="0.26" stopColor="#FFFFFF" stopOpacity="0.08" />
        <Stop offset="0.45" stopColor="#FFFFFF" stopOpacity="0.21" />
        <Stop offset="0.55" stopColor="#FFFFFF" stopOpacity="0.13" />
        <Stop offset="0.92" stopColor="#FFFFFF" stopOpacity="0.02" />
      </LinearGradient>
    </Defs>
    <Circle cx="100" cy="100" r="99.6" fill="url(#record)" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="0.65" />
    {Array.from({ length: 32 }, (_, i) => <Circle key={i} cx={100} cy={100} r={34 + i * 2}
      strokeWidth={i % 8 ? 0.4 : 0.9} stroke="#FFFFFF" strokeOpacity={i % 8 ? 0.145 : 0.22} fill="none" />)}
    <G fill="url(#light)">
      <Path d="M100 100 120 4A98 98 0 0 1 195 76Z M100 100 80 196A98 98 0 0 1 5 124Z" />
      <Path d="M100 100 134 8A98 98 0 0 1 183 48Z M100 100 66 192A98 98 0 0 1 17 152Z" opacity={0.45} />
      <Path d="M100 100 197 114A98 98 0 0 1 152 183Z M100 100 3 86A98 98 0 0 1 48 17Z" opacity={0.42} />
    </G>
    <Circle cx={100} cy={100} r={31} fill={color} />
    <Circle cx={100} cy={100} r={27} fill="none" stroke="#08080F" strokeWidth={0.75} strokeOpacity={0.28} />
    <Circle cx={100} cy={100} r={13} fill="none" stroke="#08080F" strokeWidth={0.6} strokeOpacity={0.3} />
    <Circle cx={100} cy={100} r={4} fill={colors.background} />
  </Svg>;
});

export default Vinyl;

export function Sleeve({ size, uri, image, title, sample, fallback }: {
  size: number; title: string; uri?: string; image?: ImageRef; sample?: boolean; fallback?: number;
}) {
  const reveal = useSharedValue(0);
  useEffect(() => {
    reveal.value = 0;
    reveal.value = withTiming(1, { duration: 430, easing: Easing.out(Easing.cubic) });
  }, [reveal, title]);
  const disc = useAnimatedStyle(() => ({
    transform: [{ translateX: (reveal.value - 1) * size * 0.45 }, { rotate: (reveal.value - 1) * 22 + "deg" }],
  }));
  return <View style={{ width: size * 1.46, height: size, justifyContent: "center" }} pointerEvents="none">
    <Animated.View style={[styles.disc, disc]}><Vinyl size={size * 0.975} /></Animated.View>
    <View style={styles.sleeve}>
      <Artwork title={title} image={image} uri={uri} size={size} sample={sample} fallback={fallback} radius={size * 0.046} />
      <View style={[styles.lamination, { borderRadius: size * 0.046 }]} />
    </View>
  </View>;
}

const styles = StyleSheet.create({
  disc: { position: "absolute", right: 0 },
  sleeve: { alignSelf: "flex-start", backgroundColor: colors.background, elevation: 14, borderRadius: 10, shadowColor: "#000" },
  lamination: { ...StyleSheet.absoluteFillObject, borderWidth: 0.7, borderColor: "#FFFFFF22" },
});
