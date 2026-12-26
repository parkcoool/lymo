import type { WordNote } from "@lymo/schemas/shared";
import { useRecyclingState } from "@shopify/flash-list";
import { memo } from "react";
import { Pressable, Text, View } from "react-native";

import { useRevealTranslation } from "@/entities/activity/ReadingActivity";
import { useSettingStore } from "@/entities/setting/models/settingStore";
import { readingStyle } from "@/entities/setting/utils/reading";
import Glyph from "@/shared/components/Glyph";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

import Content from "./Content";
import { styles } from "./styles";

interface SentenceProps {
  index: number;
  sentence: string;
  translation?: string | null;
  wordNotes?: WordNote[];
  active: boolean;
  marked: boolean;
  saved: boolean;
  onOpen: () => void;
}

const Sentence = memo(function Sentence({
  index, sentence, translation, wordNotes, active, marked, saved, onOpen,
}: SentenceProps) {
  const { setting } = useSettingStore();
  const { readingMode, showOriginal, showTranslation, textSize } = setting;
  const [revealed, setRevealed] = useRecyclingState(false, [index, sentence, readingMode]);
  const revealTranslation = useRevealTranslation();
  const font = readingStyle(textSize);
  const original = showOriginal || !translation;
  const learning = readingMode === "learn" && original && showTranslation && !!translation;
  const showNote = readingMode !== "listen" && (!learning || revealed);
  const focused = active || marked;
  const serif = readingMode === "listen" && /^[\p{Script=Latin}\s\p{P}\p{N}]+$/u.test(sentence);
  const type = serif ? { fontFamily: face.serif, fontSize: font.sentence.fontSize + 10,
    lineHeight: font.sentence.lineHeight + 9, letterSpacing: -0.3, paddingRight: 4 } : undefined;
  return (
    <View style={styles.box}>
      <Pressable accessible={false} style={({ pressed }) => [styles.line, pressed && styles.pressed]} onPress={onOpen}>
        {focused && <View style={styles.marker} />}
        <View style={styles.container}>
          {original && <Text textBreakStrategy="balanced" accessibilityRole="button" accessibilityState={{ selected: active || marked }}
            accessibilityHint="줄 해설과 저장 메뉴 열기" onPress={onOpen}
            style={[styles.sentence, font.sentence, type, focused && styles.current]}>
            <Content sentence={sentence} wordNotes={readingMode === "listen" ? undefined : wordNotes} />
          </Text>}
          {translation && showTranslation && (!learning || revealed) && <Text
            textBreakStrategy="balanced" accessibilityRole={original ? "text" : "button"} accessibilityState={{ selected: !original && (active || marked) }}
            onPress={onOpen} style={[styles.translation, font.translation, !original && [styles.sentence, font.sentence],
              focused && (original ? styles.lit : styles.current)]}>{translation}</Text>}
        </View>
        {saved && <View accessible accessibilityLabel="저장됨"><Glyph name="bookmark" solid color={colors.accent} size={17} /></View>}
      </Pressable>
      {learning && <Pressable accessibilityRole="button" accessibilityState={{ expanded: revealed }}
        style={styles.reveal} onPress={() => {
          if (!revealed) revealTranslation();
          setRevealed(old => !old);
        }}>
        <Glyph name={revealed ? "close" : "plus"} size={17} color={colors.accent} />
        <Text style={styles.revealText}>{revealed ? "번역 가리기" : "번역 확인"}</Text>
      </Pressable>}
      {showNote && wordNotes?.map((wordNote, index) => (
        <Pressable accessibilityRole="button" accessibilityHint="표현 저장 메뉴 열기"
          key={wordNote.word + ":" + index} style={styles.note} onPress={onOpen} accessible={false}>
          <Text style={[styles.word, font.note]}>{wordNote.word}</Text>
          <Text style={[styles.meaning, font.note]} onPress={onOpen}>{wordNote.note}</Text>
        </Pressable>
      ))}
    </View>
  );
});

export default Sentence;
