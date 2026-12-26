import type { LyricsProvider } from "@lymo/schemas/shared";
import { memo } from "react";
import { StyleSheet, Text, View } from "react-native";

import type { Section } from "@/entities/player/models/types";
import Paragraph from "@/entities/player/ui/Paragraph";
import Sentence from "@/entities/player/ui/Sentence";
import getLyricsProviderName from "@/entities/story/utils/getLyricsProviderName";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

export interface LyricRow {
  note: Section["note"];
  facts?: Section["facts"];
  sectionIndex: number;
  lyric: Section["lyrics"][number];
  startsSection: boolean;
}

interface LyricsProps {
  row: LyricRow;
  index: number;
  tailSpace: number;
  activeSection: boolean;
  activeLine: boolean;
  marked: boolean;
  saved: boolean;
  onSelect: (index: number) => void;
}

const Lyrics = memo(function Lyrics({ row, index, tailSpace, activeSection, activeLine, marked, saved, onSelect }: LyricsProps) {
  const { lyric, note, facts, startsSection } = row;
  return <View style={[styles.row, startsSection && styles.section, { paddingBottom: tailSpace }]}>
    {note && <Paragraph key={row.sectionIndex} note={note} facts={facts} active={activeSection} />}
    <Sentence index={index} sentence={lyric.text} translation={lyric.translation} wordNotes={lyric.wordNotes}
      active={activeLine} saved={saved} marked={marked} onOpen={() => onSelect(index)} />
  </View>;
});

export default Lyrics;

export function LyricsFooter({ provider }: { provider?: LyricsProvider }) {
  return <View style={styles.footer}>
    {provider && <Text style={styles.label}>가사 제공 · {getLyricsProviderName(provider)}</Text>}
  </View>;
}

const styles = StyleSheet.create({
  row: { paddingVertical: 0 },
  section: { paddingTop: 7 },
  footer: { paddingTop: 20, paddingBottom: 120, paddingHorizontal: 22 },
  label: { color: colors.onBackgroundSubtle, fontFamily: face.regular, fontSize: 13 },
});
