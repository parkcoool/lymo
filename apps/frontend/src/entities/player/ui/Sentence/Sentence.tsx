import type { WordNote } from "@lymo/schemas/shared";
import { memo } from "react";
import { Text, View } from "react-native";

import { colors } from "@/shared/constants/colors";

import Content from "./Content";
import { styles } from "./styles";

interface SentenceProps {
  sentence: string;
  translation?: string | null;
  wordNotes?: WordNote[];
  active: boolean;
}

const Sentence = memo(function Sentence({ sentence, translation, wordNotes, active }: SentenceProps) {
  const activeStyle = active ? { color: colors.onBackground } : undefined;

  return (
    <View style={styles.container}>
      <Text accessibilityState={{ selected: active }} style={[styles.sentence, activeStyle]}>
        <Content sentence={sentence} wordNotes={wordNotes} />
      </Text>
      <View style={styles.translationWrapper}>
        {translation && <Text style={[styles.translation, activeStyle]}>{translation}</Text>}
      </View>
      {wordNotes?.map((wordNote, index) => (
        <View key={`${wordNote.word}:${index}`} style={[styles.tooltip, { opacity: active ? 1 : 0.5 }]}>
          <View style={styles.tooltipBackground}>
            <Text style={styles.wordNoteSource}>{wordNote.word}</Text>
            <Text style={styles.wordNote}>{wordNote.note}</Text>
          </View>
        </View>
      ))}
    </View>
  );
});

export default Sentence;
