import type { ReactNode } from "react";
import { Modal, PanResponder, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

import Glyph from "./Glyph";

export default function Sheet({ title, onClose, children, tall = false }: {
  title: string; onClose: () => void; children: ReactNode; tall?: boolean;
}) {
  const { top, bottom } = useSafeAreaInsets();
  const handle = PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => gesture.dy > 8 && gesture.dy > Math.abs(gesture.dx),
    onPanResponderRelease: (_, gesture) => {
      if (gesture.dy > 40 || (gesture.dy > 14 && gesture.vy > 0.7)) onClose();
    },
  });
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
      <View style={[styles.backdrop, { paddingTop: top + 14 }]}>
        <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={onClose} />
        <View accessibilityViewIsModal style={[styles.sheet, tall && styles.tall, { paddingBottom: bottom + 10 }]}>
          <View {...handle.panHandlers}>
          <View style={styles.handle} />
          <View style={styles.top}>
            <Text style={styles.title} accessibilityRole="header">{title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="닫기" style={styles.close} onPress={onClose}>
              <Glyph name="close" size={24} color={colors.white} />
            </Pressable>
          </View>
          </View>
          {children}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "#000000A0" },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 26, borderTopRightRadius: 26, alignSelf: "center",
    paddingTop: 9, maxHeight: "98%", width: "100%", maxWidth: 660, overflow: "hidden" },
  tall: { height: "86%" },
  handle: { width: 38, height: 4, borderRadius: 4, alignSelf: "center", backgroundColor: "#60626A" },
  top: { paddingHorizontal: 12, paddingLeft: 22, alignItems: "center", flexDirection: "row", marginVertical: 4 },
  title: { color: colors.white, fontSize: 21, lineHeight: 30, fontFamily: face.bold, letterSpacing: -0.6, flex: 1 },
  close: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
});
