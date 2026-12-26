import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import type { GroundedFact } from "@lymo/schemas/doc";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { useSettingStore } from "@/entities/setting/models/settingStore";
import { readingStyle } from "@/entities/setting/utils/reading";
import Skeleton from "@/shared/components/Skeleton";
import { colors } from "@/shared/constants/colors";

import GroundedSources from "../GroundedSources/GroundedSources";

interface OverviewProps {
  overview?: string;
  facts?: GroundedFact[];
  ready?: boolean;
  onExpand?: () => void;
}

const collapsedLines = 5;

export default function Overview({ overview, facts, ready = true, onExpand }: OverviewProps) {
  const [expanded, setExpanded] = useState(false);
  const [long, setLong] = useState(false);
  const { setting } = useSettingStore();
  const text = overview?.trim();
  if (!text && ready) return <GroundedSources facts={facts} style={styles.sources} expandInitially />;
  const font = readingStyle(setting.textSize).translation;
  return (
    <View style={styles.wrapper}>
      <Text style={styles.label} accessibilityRole="header">곡 이야기</Text>
      {text ? <View>
        <Text numberOfLines={expanded ? undefined : collapsedLines} style={[styles.overview, font]}>{text}</Text>
        <View pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants"
          style={styles.measure}>
          <Text onTextLayout={event => setLong(event.nativeEvent.lines.length > collapsedLines)}
            style={[styles.overview, font]}>{text}</Text>
        </View>
      </View> : <View style={styles.loading}>
        <Skeleton height={14} width="100%" opacity={0.3} />
        <Skeleton height={14} width="72%" opacity={0.3} />
      </View>}
      {text && long && <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
        style={styles.button} onPress={() => { if (!expanded) onExpand?.(); setExpanded(!expanded); }}>
        <Text style={styles.buttonText}>{expanded ? "접기" : "자세히 보기"}</Text>
        <MaterialIcons name={expanded ? "expand-less" : "expand-more"} size={19} color={colors.accent} />
      </Pressable>}
      {ready && text && <GroundedSources facts={facts} />}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { paddingHorizontal: 20, gap: 8 },
  sources: { paddingHorizontal: 20 },
  label: { color: colors.white, fontSize: 17, fontWeight: "700" },
  overview: { color: "#D9DBE2", letterSpacing: -0.2 },
  measure: { position: "absolute", width: "100%", opacity: 0, height: 0, overflow: "hidden" },
  loading: { gap: 9, paddingVertical: 6 },
  button: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start" },
  buttonText: { fontSize: 14, fontWeight: "700", color: colors.accent },
});
