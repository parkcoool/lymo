import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

export default function TabStrip<T extends string>({ labels, value, onSelect }: {
  labels: Record<T, string>; value: T; onSelect: (key: T) => void;
}) {
  return <View style={styles.row} accessibilityRole="tablist">
    {(Object.keys(labels) as T[]).map(key => {
      const selected = key === value;
      return <Pressable key={key} accessibilityRole="tab" accessibilityLabel={labels[key]}
        accessibilityState={{ selected }} onPress={() => { if (!selected) onSelect(key); }}
        style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
        <Text style={[styles.text, selected && styles.selected]}>{labels[key]}</Text>
        {selected && <View style={styles.underline} />}
      </Pressable>;
    })}
  </View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "stretch", borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: "#FFFFFF38" },
  item: { flex: 1, justifyContent: "center", alignItems: "center", paddingVertical: 12, minHeight: 49 },
  pressed: { opacity: 0.6 },
  text: { fontFamily: face.medium, color: colors.onBackgroundSubtle, fontSize: 16,
    lineHeight: 22, letterSpacing: -0.4, textAlign: "center" },
  selected: { color: colors.onBackground, fontFamily: face.bold },
  underline: { position: "absolute", bottom: -0.6, height: 2.5, borderRadius: 3,
    backgroundColor: colors.accent, width: "100%" },
});
