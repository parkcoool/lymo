import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import Glyph from "@/shared/components/Glyph";
import Sheet from "@/shared/components/Sheet";
import Switch from "@/shared/components/Switch";
import TabStrip from "@/shared/components/TabStrip";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

import { useSettingStore } from "../models/settingStore";
import type { ReadingMode, TextSize } from "../models/types";
import { modes, readingStyle, sizes, toggleText } from "../utils/reading";

const descriptions: Record<ReadingMode, string> = {
  listen: "곡 소개와 설명을 접고 가사에 집중해요.",
  interpret: "가사에 번역과 문단별 해석을 곁들여 읽어요.",
  learn: "뜻을 먼저 떠올리고 각 줄의 번역을 펼쳐 보세요.",
};

function Options<K extends string>({ labels, value, onSelect }: {
  labels: Record<K, string>; value: K; onSelect: (key: K) => void;
}) {
  return <View style={styles.row} accessibilityRole="radiogroup">
    {(Object.keys(labels) as K[]).map(key => <Pressable key={key}
      accessibilityRole="radio" accessibilityState={{ checked: value === key }}
      style={[styles.option, key === value && styles.active]}
      onPress={() => onSelect(key)}>
      <Text style={[styles.label, key === value && styles.selected]}>{labels[key]}</Text>
    </Pressable>)}
  </View>;
}

export function ModeSwitch() {
  const { setting, updateSetting } = useSettingStore();
  return <TabStrip labels={modes} value={setting.readingMode}
    onSelect={(readingMode: ReadingMode) => updateSetting(prev => ({ ...prev, readingMode }))} />;
}

export function PreferenceSwitch({ label, value, onChange, disabled }: {
  label: string; value: boolean; onChange: () => void; disabled?: boolean;
}) {
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ disabled, checked: value }} accessibilityLabel={label}
      style={[styles.toggle, disabled && styles.disabled]} onPress={onChange} disabled={disabled}>
      <Text style={styles.toggleTitle}>{label}</Text>
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants">
        <Switch value={value} disabled={disabled} />
      </View>
    </Pressable>
  );
}

export default function ReadingOptions({ onClose }: { onClose: () => void }) {
  const { setting, ready, updateSetting } = useSettingStore();
  const { readingMode, textSize, showOriginal, showTranslation, showSectionNotes, autoFollow } = setting;
  const sizesForText = readingStyle(textSize);
  return (
    <Sheet title="읽기 설정" onClose={onClose}>
      <ScrollView contentContainerStyle={styles.body}>
        <ModeSwitch />
        <Text style={styles.description}>{descriptions[readingMode]}</Text>
        <View style={styles.heading}>
          <Glyph name="text" size={21} color={colors.accent} />
          <Text style={styles.title}>가사 크기</Text>
        </View>
        <Options labels={sizes} value={textSize} onSelect={(next: TextSize) =>
          updateSetting(prev => ({ ...prev, textSize: next }))} />
        <View style={styles.preview}>
          {showOriginal && <Text style={[styles.original, sizesForText.sentence, readingMode === "listen" && {
            fontFamily: face.serif, fontSize: sizesForText.sentence.fontSize + 10, lineHeight: sizesForText.sentence.lineHeight + 9,
          }]}>The moon walks home with me</Text>}
          {showTranslation && <Text style={[styles.translation, sizesForText.translation]}>달이 나와 함께 집으로 걸어가</Text>}
        </View>
        <PreferenceSwitch label="원문 표시" value={showOriginal} disabled={!ready}
          onChange={() => updateSetting(prev => toggleText(prev, "showOriginal"))} />
        <PreferenceSwitch label="번역 표시" value={showTranslation} disabled={!ready}
          onChange={() => updateSetting(prev => toggleText(prev, "showTranslation"))} />
        <Text style={styles.detail}>번역이 없는 줄은 항상 원문을 보여 드려요.</Text>
        <PreferenceSwitch label="문단 이해하기" value={readingMode !== "listen" && showSectionNotes}
          disabled={!ready || readingMode === "listen"}
          onChange={() => updateSetting(prev => ({ ...prev, showSectionNotes: !prev.showSectionNotes }))} />
        <PreferenceSwitch label="재생 중인 가사 따라가기" value={autoFollow} disabled={!ready}
          onChange={() => updateSetting(prev => ({ ...prev, autoFollow: !prev.autoFollow }))} />
        <Text style={styles.detail}>기기에서 음악을 재생할 때 현재 가사로 자동 이동해요.</Text>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 22, paddingBottom: 12 },
  row: { flexDirection: "row", backgroundColor: "#101012", borderRadius: 25, padding: 3 },
  option: { flex: 1, minHeight: 43, borderRadius: 24, alignItems: "center", justifyContent: "center",
    paddingVertical: 8, paddingHorizontal: 4 },
  active: { backgroundColor: "#39383C" },
  label: { color: colors.onSurfaceSubtle, fontFamily: face.medium, letterSpacing: -0.35, fontSize: 15 },
  selected: { color: colors.onBackground, fontFamily: face.bold },
  description: { fontSize: 14, fontFamily: face.regular, letterSpacing: -0.3, lineHeight: 21, color: colors.onBackgroundSubtle, marginTop: 13 },
  heading: { flexDirection: "row", gap: 7, alignItems: "center", marginTop: 22, marginBottom: 12 },
  title: { fontSize: 16, color: colors.white, fontFamily: face.medium, letterSpacing: -0.35 },
  preview: { marginVertical: 12, paddingVertical: 13, paddingLeft: 3, gap: 4,
    borderBottomColor: colors.divider, borderBottomWidth: 0.7, paddingBottom: 22 },
  original: { fontFamily: face.bold, color: colors.accent, letterSpacing: -0.42 },
  translation: { color: colors.onBackground, fontFamily: face.medium, letterSpacing: -0.35 },
  toggle: { minHeight: 54, flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 7 },
  toggleTitle: { fontSize: 16, color: colors.onSurface, fontFamily: face.medium, letterSpacing: -0.4, flex: 1 },
  detail: { fontSize: 14, fontFamily: face.regular, letterSpacing: -0.35, color: colors.onBackgroundSubtle, lineHeight: 21, paddingBottom: 10 },
  disabled: { opacity: 0.48 },
});
