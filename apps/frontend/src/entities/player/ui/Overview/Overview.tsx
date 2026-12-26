import type { GroundedFact } from "@lymo/schemas/doc";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useSettingStore } from "@/entities/setting/models/settingStore";
import { readingStyle } from "@/entities/setting/utils/reading";
import Glyph from "@/shared/components/Glyph";
import Skeleton from "@/shared/components/Skeleton";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

import GroundedSources from "../GroundedSources/GroundedSources";

interface OverviewProps {
  overview?: string;
  facts?: GroundedFact[];
  ready?: boolean;
  onExpand?: () => void;
  ai?: boolean;
  initiallyExpanded?: boolean;
}

const collapsedLines = 3;

export default function Overview({ overview, facts, ready = true, onExpand, ai, initiallyExpanded = false }: OverviewProps) {
  const [expanded, setExpanded] = useState(initiallyExpanded);
  const [long, setLong] = useState(false);
  const { setting } = useSettingStore();
  const text = overview?.trim();
  if (!text && ready) return <GroundedSources facts={facts} style={styles.sources} expandInitially />;
  const font = readingStyle(setting.textSize).translation;
  const header = <>
    <Glyph name="spark" size={17} color={colors.accent} />
    <Text style={styles.label} accessibilityRole="header">곡 이야기</Text>
    {ai && <Text style={styles.ai}>AI 해석</Text>}
    {long && <View style={[styles.arrow, expanded && styles.up]}>
      <Glyph name="down" size={18} color={colors.onBackgroundSubtle} />
    </View>}
  </>;
  return (
    <View style={styles.wrapper}>
      {long ? <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
        accessibilityLabel={expanded ? "곡 이야기 접기" : "곡 이야기 자세히 보기"}
        style={styles.heading} onPress={() => { if (!expanded) onExpand?.(); setExpanded(!expanded); }}>
        {header}
      </Pressable> : <View style={styles.heading}>{header}</View>}
      {text ? <View>
        <Text numberOfLines={expanded ? undefined : collapsedLines} style={[styles.overview, font]}>{text}</Text>
        <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={styles.measure}>
          <Text onTextLayout={event => setLong(event.nativeEvent.lines.length > collapsedLines)}
            style={[styles.overview, font]}>{text}</Text>
        </View>
      </View> : <View style={styles.loading}>
        <Skeleton height={14} width="100%" opacity={0.3} />
        <Skeleton height={14} width="72%" opacity={0.3} />
      </View>}
      {ready && text && <GroundedSources facts={facts} />}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { paddingHorizontal: 23, paddingTop: 9, paddingBottom: 2 },
  sources: { paddingHorizontal: 23 },
  heading: { minHeight: 44, alignItems: "center", gap: 7, flexDirection: "row" },
  label: { color: colors.onBackground, fontSize: 17, fontFamily: face.bold, letterSpacing: -0.5 },
  ai: { fontSize: 13, fontFamily: face.regular, color: colors.onBackgroundSubtle, letterSpacing: -0.28 },
  arrow: { marginLeft: "auto" },
  up: { transform: [{ rotate: "180deg" }] },
  overview: { color: "#D5D2D1", fontFamily: face.regular, letterSpacing: -0.32 },
  measure: { position: "absolute", width: "100%", opacity: 0, height: 0, overflow: "hidden" },
  loading: { gap: 9, paddingVertical: 6 },
});
