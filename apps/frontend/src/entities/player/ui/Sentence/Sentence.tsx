import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import type { WordNote } from "@lymo/schemas/shared";
import { memo, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { useSettingStore } from "@/entities/setting/models/settingStore";
import { readingStyle } from "@/entities/setting/utils/reading";
import { colors } from "@/shared/constants/colors";

import Content from "./Content";
import { styles } from "./styles";

interface SentenceProps {
  sentence: string;
  translation?: string | null;
  wordNotes?: WordNote[];
  active: boolean;
  marked: boolean;
  saved: boolean;
  onOpen: () => void;
}

const Sentence = memo(function Sentence({
  sentence, translation, wordNotes, active, marked, saved, onOpen,
}: SentenceProps) {
  const { setting } = useSettingStore();
  const { readingMode, showOriginal, showTranslation, textSize } = setting;
  const [revealed, setRevealed] = useState(false);
  const font = readingStyle(textSize);
  const original = showOriginal || !translation;
  const learning = readingMode === "learn" && original && showTranslation && !!translation;
  const showNote = readingMode !== "listen" && (!learning || revealed);
  return (
    <View style={[styles.box, marked && styles.marked, active && styles.active]}>
      <Pressable accessible={false} style={({ pressed }) => [styles.line, pressed && styles.pressed]} onPress={onOpen}>
        <View style={styles.container}>
          {original && <Text accessibilityRole="button" accessibilityState={{ selected: active || marked }}
            accessibilityHint="줄 해설과 저장 메뉴 열기" onPress={onOpen}
            style={[styles.sentence, font.sentence, active && styles.current, marked && !active && styles.match]}>
            <Content sentence={sentence} wordNotes={readingMode === "listen" ? undefined : wordNotes} />
          </Text>}
          {translation && showTranslation && (!learning || revealed) && <Text
            accessibilityRole={original ? "text" : "button"} accessibilityState={{ selected: !original && (active || marked) }}
            onPress={onOpen} style={[styles.translation, font.translation, !original && [styles.sentence, font.sentence],
              active && (original ? styles.lit : styles.current)]}>{translation}</Text>}
        </View>
        {saved && <MaterialIcons name="bookmark" accessibilityLabel="저장됨" color={colors.accent} size={17} />}
      </Pressable>
      {learning && <Pressable accessibilityRole="button" accessibilityState={{ expanded: revealed }}
        style={styles.reveal} onPress={() => setRevealed(old => !old)}>
        <MaterialIcons name={revealed ? "visibility-off" : "visibility"} size={17} color={colors.accent} />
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
