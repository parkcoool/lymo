import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import type { GroundedFact } from "@lymo/schemas/doc";
import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";

import { useSettingStore } from "@/entities/setting/models/settingStore";
import { readingStyle } from "@/entities/setting/utils/reading";
import { colors } from "@/shared/constants/colors";

import GroundedSources from "../GroundedSources/GroundedSources";

interface ParagraphProps {
  note: string | null;
  facts?: GroundedFact[];
  active: boolean;
}

const Paragraph = memo(function Paragraph({ note, facts, active }: ParagraphProps) {
  const { setting } = useSettingStore();
  if (!setting.showSectionNotes || setting.readingMode === "listen" || !note || note === "null") return null;
  return (
    <View style={[styles.card, active && styles.highlighted]}>
      <View style={styles.header}>
        <MaterialIcons name="lightbulb-outline" color={colors.lavender} size={17} />
        <Text style={styles.label}>이해하기</Text>
      </View>
      <Text style={[styles.note, readingStyle(setting.textSize).note]}>{note}</Text>
      <GroundedSources facts={facts} />
    </View>
  );
});

export default Paragraph;
const styles = StyleSheet.create({
  card: { marginHorizontal: 9, marginTop: 8, marginBottom: 7, backgroundColor: "#22212E", padding: 15,
    borderRadius: 16, gap: 6, borderWidth: 1, borderColor: "transparent" },
  highlighted: { borderColor: "#544F74" },
  header: { flexDirection: "row", gap: 5, alignItems: "center" },
  label: { color: colors.lavender, fontSize: 14, fontWeight: "700" },
  note: { color: "#DBD9EB" },
});
