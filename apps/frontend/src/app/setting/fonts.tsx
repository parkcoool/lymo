import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import Glyph from "@/shared/components/Glyph";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

import licenses from "../../../assets/fonts/licenses.json";

const preview = [face.medium, face.italic, face.brand];

export default function FontLicenses() {
  const [selected, setSelected] = useState<string>();
  return <SafeAreaView style={styles.page} edges={["bottom", "left", "right"]}>
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.note}>Lymo에 사용한 글꼴의 저작권과 이용 조건이에요. 글꼴을 누르면 원문을 볼 수 있어요.</Text>
      {licenses.map(({ name, license }, i) => <View key={name} style={styles.group}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: selected === name }}
          onPress={() => setSelected(selected === name ? undefined : name)} style={styles.row}>
          <Text style={[styles.name, { fontFamily: preview[i] }, i === 1 && styles.serif]}>{name}</Text>
          <Glyph name={selected === name ? "minus" : "plus"} size={19} color={colors.onBackgroundSubtle} />
        </Pressable>
        {selected === name && <Text style={styles.license} selectable>{license}</Text>}
      </View>)}
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: 23, paddingBottom: 40, maxWidth: 720, alignSelf: "center", width: "100%" },
  group: { borderColor: colors.divider, borderBottomWidth: 0.75 },
  note: { fontFamily: face.regular, fontSize: 15, lineHeight: 23, color: colors.onSurfaceSubtle,
    marginTop: 12, marginBottom: 16, letterSpacing: -0.3 },
  license: { fontFamily: face.regular, fontSize: 15, lineHeight: 22, color: colors.onSurfaceSubtle, marginBottom: 20 },
  name: { color: colors.white, fontSize: 21, marginRight: 8, flex: 1, letterSpacing: -0.5 },
  serif: { fontSize: 30 },
  row: { flexDirection: "row", minHeight: 67, alignItems: "center", paddingVertical: 12 },
});
