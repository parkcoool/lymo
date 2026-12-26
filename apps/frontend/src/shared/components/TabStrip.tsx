import { useEffect } from "react";
import { I18nManager, Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";

import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

export default function TabStrip<T extends string>({ labels, value, onSelect }: {
  labels: Record<T, string>; value: T; onSelect: (key: T) => void;
}) {
  const keys = Object.keys(labels) as T[];
  const index = Math.max(0, keys.indexOf(value));
  const direction = I18nManager.isRTL ? -1 : 1;
  const width = useSharedValue(0);
  const position = useSharedValue(index);
  useEffect(() => {
    position.value = withTiming(index, { duration: 210, easing: Easing.out(Easing.cubic) });
  }, [position, index]);
  const underline = useAnimatedStyle(() => ({
    width: width.value, transform: [{ translateX: direction * position.value * width.value }],
  }));
  return <View style={styles.row} accessibilityRole="tablist"
    onLayout={event => { width.value = event.nativeEvent.layout.width / Math.max(keys.length, 1); }}>
    {keys.map(key => {
      const selected = key === value;
      return <Pressable key={key} accessibilityRole="tab" accessibilityLabel={labels[key]}
        accessibilityState={{ selected }} onPress={() => { if (!selected) onSelect(key); }}
        style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
        <Text style={[styles.text, selected && styles.selected]}>{labels[key]}</Text>
      </Pressable>;
    })}
    <Animated.View pointerEvents="none" style={[styles.underline, underline]} />
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "stretch", borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#FFFFFF38" },
  item: { flex: 1, justifyContent: "center", alignItems: "center", paddingVertical: 12, minHeight: 49 },
  pressed: { opacity: 0.6 },
  text: { fontFamily: face.medium, color: colors.onBackgroundSubtle, fontSize: 16,
    lineHeight: 22, letterSpacing: -0.4, textAlign: "center" },
  selected: { color: colors.onBackground, fontFamily: face.bold },
  underline: { position: "absolute", bottom: -0.6, height: 2.5, borderRadius: 3,
    backgroundColor: colors.accent, start: 0 },
});
