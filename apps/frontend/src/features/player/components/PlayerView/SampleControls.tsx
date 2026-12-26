import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Glyph from "@/shared/components/Glyph";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";
import usePlayerQueriesEnabled from "@/shared/hooks/usePlayerQueriesEnabled";
import useWindowFocus from "@/shared/hooks/useWindowFocus";

export function useSample(enabled: boolean, total: number, initial: number | undefined, covered: boolean) {
  const [line, setLine] = useState(initial !== undefined && initial < total ? initial : 0);
  const [running, setRunning] = useState(enabled && initial === undefined);
  const foreground = usePlayerQueriesEnabled();
  const focused = useWindowFocus();
  useEffect(() => {
    if (!enabled || !focused || covered || !foreground || !running) return;
    const tick = setTimeout(() => {
      if (line + 1 < total) setLine(line + 1);
      else setRunning(false);
    }, 4000);
    return () => clearTimeout(tick);
  }, [enabled, running, line, total, covered, foreground, focused]);
  return { running, setRunning, line, setLine, total };
}

export default function SampleControls({ sample, move, onResume }: {
  sample: ReturnType<typeof useSample>; move: (line: number) => void;
  onResume: () => void;
}) {
  const { bottom } = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const compact = width < 218 + fontScale * 94;
  const { line, total, running, setRunning } = sample;
  const ended = !running && line === total - 1;
  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(bottom, 10) }]}>
      <View style={styles.bar}>
        {Array.from({ length: total }, (_, i) => <View key={i} style={[styles.dot, i <= line && styles.filled]} />)}
      </View>
      <View style={styles.row}>
        <Pressable style={styles.control} accessibilityRole="button" accessibilityLabel="이전 줄"
          disabled={line <= 0} onPress={() => move(line - 1)}>
          <MaterialIcons name="skip-previous" size={25} color={line <= 0 ? colors.divider : colors.white} />
        </Pressable>
        <Pressable style={[styles.control, styles.toggle]} accessibilityRole="button"
          accessibilityLabel={ended ? "처음부터 보기" : running ? "예시 일시정지" : "예시 이어 보기"}
          onPress={() => {
            if (ended) move(0);
            if (!running) onResume();
            setRunning(!running);
          }}>
          <Glyph name={ended ? "sync" : running ? "pause" : "play"} solid={!running && !ended} size={22} color={colors.accentInk} />
        </Pressable>
        <Pressable style={styles.control} accessibilityRole="button" accessibilityLabel="다음 줄"
          disabled={line >= total - 1} onPress={() => move(line + 1)}>
          <MaterialIcons name="skip-next" size={25} color={line >= total - 1 ? colors.divider : colors.white} />
        </Pressable>
        <Text style={styles.count}>{line + 1} / {total}</Text>
        <Pressable style={styles.cta} accessibilityRole="button" accessibilityLabel="곡 찾기" onPress={() => router.dismissTo("/search")}>
          {!compact && <Text style={styles.ctaLabel}>곡 찾기</Text>}
          <Glyph name={compact ? "search" : "arrow"} size={compact ? 23 : 17} color={colors.accent} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: 10, backgroundColor: colors.background, gap: 9 },
  bar: { flexDirection: "row", gap: 4 },
  dot: { height: 3, borderRadius: 2, flex: 1, backgroundColor: colors.divider },
  filled: { backgroundColor: colors.accent },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap" },
  control: { width: 46, height: 46, alignItems: "center", justifyContent: "center" },
  toggle: { borderRadius: 24, backgroundColor: colors.accent },
  count: { flexGrow: 1, marginLeft: 8, color: colors.onSurfaceSubtle, fontSize: 14, fontFamily: face.medium, fontVariant: ["tabular-nums"] },
  cta: { minWidth: 46, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, justifyContent: "center", minHeight: 46 },
  ctaLabel: { color: colors.accent, fontSize: 15, fontFamily: face.medium, letterSpacing: -0.38 },
});
