import type { LyricsProvider } from "@lymo/schemas/shared";
import { memo } from "react";
import { Text, View } from "react-native";

import type { Section } from "@/entities/player/models/types";
import Paragraph from "@/entities/player/ui/Paragraph";
import Sentence from "@/entities/player/ui/Sentence";
import getLyricsProviderName from "@/entities/story/utils/getLyricsProviderName";

import { styles } from "./styles";

export interface LyricRow {
  note: Section["note"];
  facts?: Section["facts"];
  sectionIndex: number;
  lyric: Section["lyrics"][number];
  startsSection: boolean;
}

interface LyricsProps {
  row: LyricRow;
  activeSection: boolean;
  activeLine: boolean;
  isCompleted: boolean;
}

const Lyrics = memo(function Lyrics({ row, activeSection, activeLine, isCompleted }: LyricsProps) {
  const { lyric, note, facts, startsSection } = row;

  const sentence = (
    <Sentence
      sentence={lyric.text}
      translation={lyric.translation}
      wordNotes={lyric.wordNotes}
      active={activeLine}
    />
  );
  return (
    <View style={[styles.lyrics, startsSection && styles.sectionStart]}>
      {note ? (
        <Paragraph note={note} facts={facts} active={activeSection} isCompleted={isCompleted}>
          {sentence}
        </Paragraph>
      ) : (
        <View style={styles.sentence}>{sentence}</View>
      )}
    </View>
  );
});

export default Lyrics;

export function LyricsFooter({ provider }: { provider?: LyricsProvider }) {
  return (
    <View style={styles.container}>
      {provider && (
        <View style={styles.lyricsProviderWrapper}>
          <Text style={styles.lyricsProviderText}>가사 제공: {getLyricsProviderName(provider)}</Text>
        </View>
      )}
    </View>
  );
}
