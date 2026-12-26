import type { GroundedFact } from "@lymo/schemas/doc";
import { useMemo, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";

import { showMessage } from "@/shared/components/Prompt";
import { colors } from "@/shared/constants/colors";

import getDisplayableGroundedFacts from "../../utils/getDisplayableGroundedFacts";

interface GroundedSourcesProps {
  facts?: GroundedFact[];
  lightBackground?: boolean;
  style?: StyleProp<ViewStyle>;
  expandInitially?: boolean;
}

export default function GroundedSources({ facts, lightBackground = false, style, expandInitially = false }: GroundedSourcesProps) {
  const [expanded, setExpanded] = useState(expandInitially);
  const groups = useMemo(() => getDisplayableGroundedFacts(facts), [facts]);
  if (groups.length === 0) return null;

  const color = lightBackground ? colors.surface : colors.onBackground;
  const subduedColor = lightBackground ? colors.surface : colors.onBackgroundSubtle;

  return (
    <View style={[styles.wrapper, style]}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        style={styles.button}
        onPress={() => setExpanded((value) => !value)}
      >
        <Text style={[styles.buttonText, { color }]}>{expanded ? "출처 접기" : "출처 보기"}</Text>
      </Pressable>
      {expanded && groups.map(({ claim, sources }, index) => (
        <View key={`${index}:${claim}`} style={styles.group}>
          <Text style={[styles.claim, { color }]}>{claim}</Text>
          {sources.map(({ url, hostname, title }) => (
            <Pressable
              key={url}
              accessibilityRole="link"
              accessibilityHint="브라우저에서 열기"
              style={styles.source}
              onPress={() => {
                void Linking.openURL(url).catch(() => showMessage("출처 링크를 열지 못했어요."));
              }}
            >
              <Text style={[styles.link, { color }]}>{title ?? hostname}</Text>
              {title && <Text style={[styles.host, { color: subduedColor }]}>{hostname}</Text>}
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { alignItems: "stretch", gap: 8 },
  button: { minHeight: 44, alignSelf: "flex-start", justifyContent: "center" },
  buttonText: { fontSize: 14, fontWeight: "600" },
  group: { paddingVertical: 6 },
  claim: { fontSize: 14, lineHeight: 20 },
  source: { minHeight: 44, justifyContent: "center", paddingVertical: 4 },
  link: { fontSize: 14, textDecorationLine: "underline" },
  host: { fontSize: 12 },
});
