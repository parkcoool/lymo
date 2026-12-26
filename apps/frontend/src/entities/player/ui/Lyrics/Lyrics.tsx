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
  sectionSpace: boolean;
  activeLine: boolean;
  marked: boolean;
  saved: boolean;
  onSelect: (index: number) => void;
}

export function SectionNote({ row, active }: { row: LyricRow; active: boolean }) {
  return <View style={styles.section}>
    <Paragraph key={row.sectionIndex} note={row.note} facts={row.facts} active={active} />
  </View>;
}

const Lyrics = memo(function Lyrics({ row, index, sectionSpace, activeLine, marked, saved, onSelect }: LyricsProps) {
  const { lyric } = row;
  return <View style={sectionSpace && styles.section}>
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
  section: { paddingTop: 7 },
  footer: { paddingTop: 20, paddingBottom: 120, paddingHorizontal: 22 },
  label: { color: colors.onBackgroundSubtle, fontFamily: face.regular, fontSize: 13 },
});
