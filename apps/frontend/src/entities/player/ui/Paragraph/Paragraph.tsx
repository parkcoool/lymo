import type { GroundedFact } from "@lymo/schemas/doc";
import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";

import { useSettingStore } from "@/entities/setting/models/settingStore";
import { readingStyle } from "@/entities/setting/utils/reading";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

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
    <View style={[styles.annotation, active && styles.highlighted]}>
      <Text textBreakStrategy="balanced" style={[styles.note, readingStyle(setting.textSize).note, active && styles.lit]}>{note}</Text>
      <GroundedSources facts={facts} />
    </View>
  );
});

export default Paragraph;
const styles = StyleSheet.create({
  annotation: { marginHorizontal: 23, marginTop: 14, marginBottom: 10, paddingLeft: 14,
    borderLeftWidth: 2, borderColor: "#524C4C" },
  highlighted: { borderColor: colors.accent },
  note: { color: colors.onSurfaceSubtle, fontFamily: face.regular, letterSpacing: -0.3 },
  lit: { color: "#E6DAD1" },
});
