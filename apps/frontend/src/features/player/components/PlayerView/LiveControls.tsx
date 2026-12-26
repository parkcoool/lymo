import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Glyph from "@/shared/components/Glyph";
import Switch from "@/shared/components/Switch";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

interface Props {
  line: number;
  total: number;
  follow: boolean;
  onToggle: () => void;
  onReturn?: () => void;
  currentIsAbove: boolean;
  playing?: boolean;
  children?: ReactNode;
}

// A stable footer keeps controls out of the lyric viewport. Show the current
// lyric number, never an extrapolated timestamp or a seekable media control.
export default function LiveControls({
  line, total, follow, onToggle, onReturn, currentIsAbove, playing, children,
}: Props) {
  const { bottom, left, right } = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const space = width - left - right;
  const small = space < 190 + Math.min(1.5, fontScale) * 122;
  const inset = space < 300 ? 10 : 19;
  const current = line >= 0 && line < total ? line + 1 : 0;
  return (
    <View style={[styles.wrap, { paddingLeft: left + inset, paddingRight: right + inset, paddingBottom: Math.max(bottom, 10) }]}>
      <View style={styles.bar}>
        {current > 0 && <View style={[styles.fill, { width: `${current * 100 / total}%` }]} />}
      </View>
      <View style={styles.row}>
        <Pressable accessibilityRole="switch" accessibilityState={{ checked: follow }}
          accessibilityLabel="재생 중인 가사 따라가기" accessibilityHint="이 곡에서만 바뀌어요."
          onPress={onToggle} style={({ pressed }) => [styles.toggle, pressed && styles.pressed]}>
          <Switch value={follow} />
          {space >= 270 && <Text style={styles.label} maxFontSizeMultiplier={1.5}>{small ? "자동" : "자동 이동"}</Text>}
        </Pressable>
        <View style={styles.middle}>
          {onReturn ? <Pressable accessibilityRole="button" accessibilityLabel="현재 가사로 이동"
            onPress={onReturn} style={({ pressed }) => [styles.jump, pressed && styles.pressed]}>
            <View style={[styles.pill, small && styles.narrow]}>
              <View style={{ transform: [{ rotate: currentIsAbove ? "-90deg" : "90deg" }] }}>
                <Glyph size={17} name="arrow" color={colors.black} />
              </View>
              {space >= 242 && <Text numberOfLines={1} adjustsFontSizeToFit style={styles.target}
                maxFontSizeMultiplier={1.5}>{small ? "현재 줄" : "현재 가사"}</Text>}
            </View>
          </Pressable> : current > 0 ?
            <Text style={styles.position} maxFontSizeMultiplier={1.5} numberOfLines={1} adjustsFontSizeToFit
              accessibilityLabel={`전체 ${total}줄 중 ${current}번째 줄`}>
              <Text style={styles.current}>{current}</Text> / {total}
            </Text> : null}
        </View>
        <View style={styles.action}>
          {playing === false && <View accessible accessibilityLabel="음악 일시 정지">
            <Glyph name="pause" color={colors.onBackgroundSubtle} size={20} />
          </View>}
          {children}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.background, gap: 10, paddingTop: 8 },
  bar: { backgroundColor: colors.divider, height: 3, borderRadius: 3 },
  fill: { backgroundColor: colors.accent, height: 3, borderRadius: 3 },
  row: { flexDirection: "row", minHeight: 50, alignItems: "center" },
  toggle: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: 9 },
  label: { fontSize: 14, fontFamily: face.medium, color: colors.onSurface, letterSpacing: -0.33 },
  middle: { flex: 1, paddingHorizontal: 6, alignItems: "center" },
  jump: { minHeight: 48, minWidth: 48, justifyContent: "center", maxWidth: "100%" },
  pill: { height: 41, paddingHorizontal: 14, borderRadius: 28, flexDirection: "row", gap: 6,
    alignItems: "center", justifyContent: "center", backgroundColor: "#FFF8F1" },
  narrow: { paddingHorizontal: 10, gap: 4 },
  target: { color: colors.black, fontFamily: face.bold, fontSize: 14, letterSpacing: -0.45, flexShrink: 1 },
  position: { color: colors.onBackgroundSubtle, fontFamily: face.medium, fontSize: 14, fontVariant: ["tabular-nums"] },
  current: { color: colors.onSurface, fontFamily: face.bold },
  action: { height: 50, width: 50, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.65 },
});
