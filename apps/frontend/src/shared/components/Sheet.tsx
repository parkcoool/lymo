import { useMemo, type ReactNode } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

import Glyph from "./Glyph";

export default function Sheet({ title, onClose, onBack, children, tall = false }: {
  title: string; onClose: () => void; onBack?: () => void; children: ReactNode; tall?: boolean;
}) {
  const { top, bottom } = useSafeAreaInsets();
  const drag = useSharedValue(0);
  const handle = useMemo(() => Gesture.Pan().activeOffsetY(8).failOffsetX([-32, 32])
    .onUpdate(event => { drag.value = Math.max(0, event.translationY); })
    .onFinalize((event, success) => {
      if (success && (event.translationY > 68 || (event.translationY > 14 && event.velocityY > 700))) {
        scheduleOnRN(onClose);
      } else {
        drag.value = withTiming(0, { duration: 160, easing: Easing.out(Easing.quad) });
      }
    }), [drag, onClose]);
  const sheetPosition = useAnimatedStyle(() => ({ transform: [{ translateY: drag.value }] }));
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onBack ?? onClose}>
      <GestureHandlerRootView style={[styles.backdrop, { paddingTop: top + 14 }]}>
        <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={onClose} />
        <Animated.View accessibilityViewIsModal style={[styles.sheet, tall && styles.tall, sheetPosition, { paddingBottom: bottom + 10 }]}>
          <GestureDetector gesture={handle}>
            <View collapsable={false}>
              <View style={styles.handle} />
              <View style={styles.top}>
                {onBack && <Pressable accessibilityRole="button" accessibilityLabel="이전 메뉴" style={[styles.close, styles.back]} onPress={onBack}>
                  <Glyph name="back" size={22} color={colors.white} />
                </Pressable>}
                <Text textBreakStrategy="balanced" style={styles.title} accessibilityRole="header">{title}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="닫기" style={styles.close} onPress={onClose}>
                  <Glyph name="close" size={24} color={colors.white} />
                </Pressable>
              </View>
            </View>
          </GestureDetector>
          {children}
        </Animated.View>
      </GestureHandlerRootView>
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
  back: { marginLeft: -12, marginRight: 2 },
  close: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
});
