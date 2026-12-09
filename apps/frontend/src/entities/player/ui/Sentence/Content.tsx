import type { WordNote } from "@lymo/schemas/shared";
import { Text } from "react-native";

import { styles } from "./styles";

export default function Content({ sentence, wordNotes }: { sentence: string; wordNotes?: WordNote[] }) {
  if (!wordNotes?.length) return sentence;

  const lowercase = sentence.toLowerCase();
  const matches = wordNotes
    .filter(({ word }) => word.length > 0)
    .map(({ word }) => ({ start: lowercase.indexOf(word.toLowerCase()), length: word.length }))
    .filter(({ start }) => start >= 0)
    .sort((left, right) => left.start - right.start || right.length - left.length);

  const parts = [];
  let cursor = 0;
  for (const { start, length } of matches) {
    if (start < cursor) continue;
    parts.push(sentence.slice(cursor, start));
    parts.push(
      <Text key={start} style={styles.highlight}>
        {sentence.slice(start, start + length)}
      </Text>
    );
    cursor = start + length;
  }
  parts.push(sentence.slice(cursor));
  return <>{parts}</>;
}
