import { useState } from "react";
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { useReadingResult } from "@/entities/activity/ReadingActivity";
import type { LyricRow } from "@/entities/player/ui/Lyrics/Lyrics";
import Glyph from "@/shared/components/Glyph";
import Sheet from "@/shared/components/Sheet";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

const normalize = (text: string) => text.normalize("NFKC").toLowerCase().replace(/\s+/gu, "");

export default function LineFinder({ rows, onMove, onClose }: {
  rows: LyricRow[]; onMove: (index: number) => void; onClose: () => void;
}) {
  const [input, setInput] = useState("");
  const term = normalize(input);
  const results = rows.flatMap(({ lyric }, index) => !term || String(index + 1) === term ||
    normalize(lyric.text).includes(term) || normalize(lyric.translation ?? "").includes(term) ? [{ index, lyric }] : []);
  useReadingResult(false, results.some(({ lyric }) => !!lyric.translation?.trim()), false, false);
  return <Sheet title="가사에서 찾기" tall onClose={onClose}>
    <View style={styles.form}>
      <Glyph name="search" size={21} color={colors.onSurfaceSubtle} />
      <TextInput style={styles.input} value={input} onChangeText={setInput} accessibilityLabel="가사 검색"
        autoCorrect={false} maxLength={120} placeholder="원문, 번역 또는 줄 번호" selectionColor={colors.accent}
        placeholderTextColor={colors.onSurfaceSubtle} returnKeyType="search" />
      {!!input && <Pressable style={styles.clear} accessibilityRole="button" accessibilityLabel="검색어 지우기"
        onPress={() => setInput("")}>
        <Glyph name="close" size={19} color={colors.onSurfaceSubtle} />
      </Pressable>}
    </View>
    <FlatList contentContainerStyle={styles.list} data={results} keyExtractor={item => String(item.index)}
      keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      ListEmptyComponent={<Text style={styles.empty}>일치하는 가사가 없어요.</Text>}
      renderItem={({ item: { index, lyric } }) => <Pressable accessibilityRole="button" accessibilityHint="이 줄로 이동"
        style={({ pressed }) => [styles.row, pressed && styles.pressed]} onPress={() => onMove(index)}>
        <Text style={styles.num}>{index + 1}</Text>
        <View style={styles.meta}>
          <Text style={styles.text}>{lyric.text}</Text>
          {!!lyric.translation && <Text style={styles.translation}>{lyric.translation}</Text>}
        </View>
      </Pressable>}
    />
  </Sheet>;
}

const styles = StyleSheet.create({
  form: { marginHorizontal: 22, marginBottom: 10, paddingLeft: 16, gap: 8, alignItems: "center",
    backgroundColor: colors.background, borderRadius: 26, flexDirection: "row" },
  input: { flex: 1, color: colors.white, fontFamily: face.regular, fontSize: 16, minHeight: 50, letterSpacing: -0.35 },
  clear: { width: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
  list: { paddingHorizontal: 22, paddingBottom: 28 },
  empty: { color: colors.onBackgroundSubtle, fontSize: 15, fontFamily: face.regular, textAlign: "center", paddingVertical: 24 },
  row: { flexDirection: "row", gap: 12, paddingVertical: 14, alignItems: "flex-start", borderBottomWidth: 0.6, borderColor: colors.divider },
  pressed: { opacity: 0.6 },
  num: { minWidth: 28, color: colors.accent, fontSize: 14, fontFamily: face.medium, lineHeight: 24, fontVariant: ["tabular-nums"] },
  meta: { flex: 1, gap: 4 },
  text: { color: colors.white, fontSize: 16, lineHeight: 24, fontFamily: face.medium, letterSpacing: -0.3 },
  translation: { color: colors.onSurfaceSubtle, fontFamily: face.regular, letterSpacing: -0.25, fontSize: 15, lineHeight: 22 },
});
