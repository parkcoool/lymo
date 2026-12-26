import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { clipKey, clipLimit, type AlbumCard, type Clip } from "@/entities/library/shelf";
import { useShelf } from "@/entities/library/ShelfProvider";
import type { LyricRow } from "@/entities/player/ui/Lyrics/Lyrics";
import { useSettingStore } from "@/entities/setting/models/settingStore";
import { readingStyle } from "@/entities/setting/utils/reading";
import Sheet from "@/shared/components/Sheet";
import { colors } from "@/shared/constants/colors";

export default function LineDetails({ line, card, row, note, onClose }: {
  line: number; card: AlbumCard; row: LyricRow; note?: string | null; onClose: () => void;
}) {
  const { setting } = useSettingStore();
  const font = readingStyle(setting.textSize);
  const { ready, error, retry, savingFailed, shelf, dispatch } = useShelf();
  const [notice, setNotice] = useState<string>();
  const { text, translation, wordNotes } = row.lyric;

  const save = (kind: Clip["kind"], original: string, meaning: string) => {
    const item = { ...card, kind, text: original, meaning, line, savedAt: 0 };
    const key = clipKey(item);
    const saved = shelf.clips.some(clip => clipKey(clip) === key);
    const label = kind === "line" ? "가사" : "표현";
    const toggle = () => {
      const changed = dispatch({ type: "toggle", clip: { ...item, savedAt: Date.now() } });
      if (!changed) {
        setNotice(shelf.clips.length >= clipLimit ? "보관함이 가득 찼어요. 저장한 항목을 먼저 지워 주세요." :
          "이 항목은 저장할 수 없어요.");
      } else {
        setNotice(saved ? "저장을 취소했어요." : "보관함의 ‘" + label + "’에서 다시 볼 수 있어요.");
      }
    };
    return <Pressable disabled={!ready} onPress={toggle} accessibilityRole="button"
      accessibilityLabel={(kind === "word" ? original + " " : "") + label + (saved ? " 저장 취소" : " 저장")}
      accessibilityState={{ selected: saved, disabled: !ready }} style={styles.save}>
      <MaterialIcons name={saved ? "bookmark" : "bookmark-border"} size={21} color={colors.accent} />
      <Text style={styles.saveLabel}>{saved ? "저장 취소" : label + " 저장"}</Text>
    </Pressable>;
  };
  return <Sheet title={(line + 1) + "번째 줄"} onClose={onClose}>
    <ScrollView contentContainerStyle={styles.body}>
      <Text selectable style={[styles.original, font.sentence]}>{text}</Text>
      {!!translation && <Text selectable style={[styles.translation, font.translation]}>{translation}</Text>}
      {save("line", text, translation ?? "")}
      {!!note && note !== "null" && <View style={styles.block}>
        <Text style={styles.heading}>이 문단의 뜻</Text>
        <Text style={[styles.content, font.note]}>{note}</Text>
      </View>}
      {wordNotes?.map(({ word, note }, index) => <View key={word + ":" + index} style={styles.block}>
        <Text style={[styles.word, font.translation]}>{word}</Text>
        <Text style={[styles.content, font.note]}>{note}</Text>
        {save("word", word, note)}
      </View>)}
      {(error || savingFailed) ? <Pressable accessibilityRole="button" onPress={retry} style={styles.feedback}>
        <Text style={styles.issue}>보관함을 저장하거나 읽지 못했어요. 다시 시도</Text>
      </Pressable> : <View style={styles.feedback}>
        <Text accessibilityLiveRegion="polite" style={styles.hint}>{!ready ? "보관함 연결을 기다리고 있어요." :
          notice ?? "저장한 가사와 표현은 이 기기에만 남아요."}</Text>
      </View>}
    </ScrollView>
  </Sheet>;
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 22, paddingTop: 6, paddingBottom: 10, gap: 6 },
  original: { color: colors.white, fontWeight: "700" },
  translation: { color: colors.onSurfaceSubtle },
  save: { flexDirection: "row", gap: 7, alignItems: "center", minHeight: 46, alignSelf: "flex-start", paddingRight: 14 },
  saveLabel: { color: colors.accent, fontSize: 15, fontWeight: "700" },
  block: { gap: 6, paddingVertical: 10, borderTopWidth: 1, borderColor: colors.divider },
  word: { color: colors.lavender, fontWeight: "700" },
  heading: { color: colors.lavender, fontWeight: "700", fontSize: 14 },
  content: { color: colors.onSurface },
  feedback: { paddingVertical: 12, minHeight: 46 },
  issue: { color: colors.danger, fontSize: 15 },
  hint: { fontSize: 14, color: colors.onBackgroundSubtle, lineHeight: 20 },
});
