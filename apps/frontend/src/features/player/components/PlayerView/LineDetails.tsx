import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { localActivity } from "@/entities/activity/activityStore";
import { useReadingSheet } from "@/entities/activity/ReadingActivity";
import { clipLimit, findBookmark, type AlbumCard, type Clip } from "@/entities/library/shelf";
import { useShelf } from "@/entities/library/ShelfProvider";
import type { LyricRow } from "@/entities/player/ui/Lyrics/Lyrics";
import { useSettingStore } from "@/entities/setting/models/settingStore";
import { readingStyle } from "@/entities/setting/utils/reading";
import Glyph from "@/shared/components/Glyph";
import Sheet from "@/shared/components/Sheet";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";
import { feedback } from "@/shared/utils/feedback";

export default function LineDetails({ line, card, row, note, onClose, allowWord, onReport }: {
  onReport?: () => void;
  line: number; allowWord: boolean; card: AlbumCard; row: LyricRow; note?: string | null; onClose: () => void;
}) {
  const { setting } = useSettingStore();
  const font = readingStyle(setting.textSize);
  const { ready, error, retry, savingFailed, shelf, dispatch } = useShelf();
  const [notice, setNotice] = useState<string>();
  const { text, translation, wordNotes } = row.lyric;
  useReadingSheet(!!(translation?.trim() || wordNotes?.length || (note && note !== "null")));
  const latin = /^[\p{Script=Latin}\s\p{P}\p{N}]+$/u.test(text);

  const save = (kind: Clip["kind"], original: string, meaning: string) => {
    const item = { ...card, kind, text: original, meaning, line, savedAt: 0 };
    const saved = findBookmark(shelf.clips, item);
    const label = kind === "line" ? "가사" : "표현";
    const toggle = () => {
      const changed = saved ? dispatch({ type: "removeClip", clip: saved }) :
        dispatch({ type: "toggle", clip: { ...item, savedAt: Date.now() } });
      if (!changed) {
        setNotice(shelf.clips.length >= clipLimit ? "보관함이 가득 찼어요. 저장한 항목을 먼저 지워 주세요." :
          "이 항목은 저장할 수 없어요.");
      } else {
        feedback(saved ? "remove" : "save");
        if (!saved) localActivity(kind);
        setNotice(saved ? "저장을 취소했어요." : "보관함의 ‘" + label + "’에서 다시 볼 수 있어요.");
      }
    };
    return <Pressable disabled={!ready} onPress={toggle} accessibilityRole="button"
      accessibilityLabel={(kind === "word" ? original + " " : "") + label + (saved ? " 저장 취소" : " 저장")}
      accessibilityState={{ selected: !!saved, disabled: !ready }} style={({ pressed }) => [styles.save, saved && styles.saved, pressed && styles.pressed]}>
      <Glyph name="bookmark" solid={!!saved} size={18} color={colors.accent} />
      <Text style={styles.saveLabel}>{saved ? "저장 취소" : label + " 저장"}</Text>
    </Pressable>;
  };
  return <Sheet title={(line + 1) + "번째 줄"} onClose={onClose}>
    <ScrollView contentContainerStyle={styles.body}>
      <Text selectable style={[styles.original, font.sentence, latin && { fontFamily: face.serif,
        letterSpacing: -0.3, fontSize: font.sentence.fontSize + 10, lineHeight: font.sentence.lineHeight + 9 }]}>{text}</Text>
      {!!translation && <Text selectable style={[styles.translation, font.translation]}>{translation}</Text>}
      {save("line", text, translation ?? "")}
      {!!note && note !== "null" && <View style={styles.block}>
        <View style={styles.head}>
          <Glyph name="spark" size={16} color={colors.accent} />
          <Text style={styles.heading}>이 문단의 뜻</Text>
        </View>
        <Text textBreakStrategy="balanced" style={[styles.content, font.note]}>{note}</Text>
      </View>}
      {wordNotes?.map(({ word, note }, index) => <View key={word + ":" + index} style={styles.block}>
        <Text style={[styles.word, font.sentence]}>{word}</Text>
        <Text textBreakStrategy="balanced" style={[styles.content, font.note]}>{note}</Text>
        {allowWord ? save("word", word, note) : <Text style={styles.hint}>해석을 완성하면 표현을 저장할 수 있어요.</Text>}
      </View>)}
      {(error || savingFailed) ? <Pressable accessibilityRole="button" onPress={retry} style={styles.feedback}>
        <Text style={styles.issue}>보관함을 저장하거나 읽지 못했어요. 다시 시도</Text>
      </Pressable> : <View style={styles.feedback}>
        <Text accessibilityLiveRegion="polite" style={styles.hint}>{!ready ? "보관함 연결을 기다리고 있어요." :
          notice ?? "저장한 가사와 표현은 이 기기에만 남아요."}</Text>
      </View>}
      {onReport && <Pressable accessibilityRole="button" onPress={onReport}
        style={({ pressed }) => [styles.report, pressed && styles.pressed]}>
        <Glyph name="flag" color={colors.onBackgroundSubtle} size={16} />
        <Text style={styles.hint}>이 줄의 해석 신고</Text>
      </Pressable>}
    </ScrollView>
  </Sheet>;
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 22, paddingTop: 5, paddingBottom: 8, gap: 7 },
  original: { color: "#FFF9F2", fontFamily: face.bold, letterSpacing: -0.5, paddingRight: 4 },
  translation: { color: "#DFDCDA", fontFamily: face.regular, letterSpacing: -0.35 },
  save: { flexDirection: "row", gap: 7, alignItems: "center", minHeight: 44, alignSelf: "flex-start", paddingHorizontal: 15,
    borderRadius: 24, marginTop: 7, backgroundColor: "#292427", marginBottom: 9 },
  saved: { backgroundColor: colors.primaryBackground },
  pressed: { opacity: 0.58 },
  saveLabel: { color: colors.accent, fontSize: 14, fontFamily: face.medium, letterSpacing: -0.35 },
  block: { gap: 7, paddingTop: 17, paddingBottom: 7, borderTopWidth: 0.65, borderColor: "#FFFFFF20" },
  word: { color: colors.white, fontFamily: face.bold, letterSpacing: -0.45 },
  head: { flexDirection: "row", gap: 6, alignItems: "center" },
  heading: { color: colors.onBackground, fontFamily: face.medium, fontSize: 15, letterSpacing: -0.35 },
  content: { color: "#D9D5D4", fontFamily: face.regular, letterSpacing: -0.3 },
  report: { minHeight: 48, alignItems: "center", gap: 8, flexDirection: "row", alignSelf: "flex-start" },
  feedback: { paddingVertical: 9, minHeight: 42 },
  issue: { color: colors.danger, fontSize: 15, fontFamily: face.medium },
  hint: { fontSize: 14, color: colors.onBackgroundSubtle, lineHeight: 20, fontFamily: face.regular, letterSpacing: -0.3 },
});
