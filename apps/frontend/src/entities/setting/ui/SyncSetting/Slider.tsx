import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";

import getNewSyncValue from "@/entities/setting/utils/getNewSyncValue";
import getSyncText from "@/entities/setting/utils/getSyncText";
import { offsetAtPoint, positionForOffset } from "@/entities/setting/utils/offsetScale";
import { colors } from "@/shared/constants/colors";

interface SliderProps {
  value: number;
  onValueChange: (value: number) => void;
}

const ticks = Array.from({ length: 41 }, (_, i) => i - 20);
const actions = [{ name: "increment", label: "0.1초 앞당기기" }, { name: "decrement", label: "0.1초 늦추기" }];

export default function Slider({ value, onValueChange }: SliderProps) {
  const [width, setWidth] = useState(0);
  const latest = useRef({ value, onValueChange });
  useLayoutEffect(() => { latest.current = { value, onValueChange }; }, [value, onValueChange]);
  const gestures = useMemo(() => {
    const move = (x: number) => {
      const next = offsetAtPoint(x - 6, width - 12);
      if (next === undefined || next === latest.current.value) return;
      // Two gesture events can arrive before React commits the first value.
      latest.current.value = next;
      latest.current.onValueChange(next);
    };
    const pan = Gesture.Pan().runOnJS(true).activeOffsetX([-3, 3]).failOffsetY([-10, 10])
      .onUpdate(event => move(event.x)).onEnd(event => move(event.x));
    const tap = Gesture.Tap().maxDeltaY(10).maxDeltaX(6).runOnJS(true).onEnd((event, ok) => { if (ok) move(event.x); });
    return Gesture.Exclusive(pan, tap);
  }, [width]);
  const progress = positionForOffset(value);
  return <GestureDetector gesture={gestures}>
    <View accessible accessibilityRole="adjustable" accessibilityLabel="가사 싱크 조절"
      accessibilityValue={{ min: -10000, max: 10000, now: value, text: getSyncText(value) || "원래대로" }}
      accessibilityActions={actions} onAccessibilityAction={event => {
        const action = event.nativeEvent.actionName;
        if (action === "increment" || action === "decrement") {
          onValueChange(getNewSyncValue(value, action === "increment" ? 1 : -1));
        }
      }}
      style={styles.ruler} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
      <View pointerEvents="none" style={styles.scale}>
        {ticks.map(tick => {
          const hot = (tick === 0 || Math.sign(tick) === Math.sign(value)) && Math.abs(tick * 500) <= Math.abs(value);
          return <View key={tick} style={[styles.tick, tick % 5 === 0 && styles.major, !tick && styles.center, hot && styles.hot]} />;
        })}
        <View style={[styles.cursor, { left: `${progress * 100}%` }]} />
      </View>
    </View>
  </GestureDetector>;
}

const styles = StyleSheet.create({
  ruler: { flex: 1, minHeight: 56, justifyContent: "center", paddingHorizontal: 6, direction: "ltr" },
  scale: { height: 42, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  tick: { height: 10, width: 1.5, borderRadius: 1, backgroundColor: "#6C6A72" },
  major: { height: 18, backgroundColor: "#A7A5AC" },
  center: { height: 26 },
  hot: { backgroundColor: colors.accent },
  cursor: { position: "absolute", height: 36, top: 3, marginLeft: -3, width: 6, borderRadius: 5, backgroundColor: colors.accent },
});
