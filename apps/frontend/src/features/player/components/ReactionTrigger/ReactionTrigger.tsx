import { type ReactionEmoji, ReactionEmojiSchema } from "@lymo/schemas/shared";
import { useCallback, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, useWindowDimensions, Vibration, View } from "react-native";
import Animated, { FadeInDown, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Glyph from "@/shared/components/Glyph";
import Sheet from "@/shared/components/Sheet";
import { colors } from "@/shared/constants/colors";

import { styles } from "./styles";

interface ReactionTriggerProps {
  onReact: (emoji: ReactionEmoji) => void;
  bucketIndex: number;
  isPending: boolean;
}

const arrive = FadeInDown.duration(170);
const leave = FadeOut.duration(120);
const gap = 7;

export default function ReactionTrigger({ onReact, bucketIndex, isPending }: ReactionTriggerProps) {
  const { bottom } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [isOpen, setIsOpen] = useState(false);
  const selected = useRef(false);
  const close = useCallback(() => setIsOpen(false), []);
  const seconds = bucketIndex * 5;
  const stamp = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  const available = Math.min(width, 660) - 36;
  // Four or six columns keep the last row full. Short landscape windows
  // scroll inside the sheet, never across the lyric text.
  const columns = available >= 6 * 48 + 5 * gap ? 6 : 4;
  const tile = Math.min(76, Math.floor((available - (columns - 1) * gap) / columns));

  const choose = (emoji: ReactionEmoji) => {
    if (selected.current || isPending) return;
    selected.current = true;
    close();
    Vibration.vibrate(10);
    onReact(emoji);
  };

  return (
    <>
      <Animated.View style={[styles.trigger, { bottom: bottom + 16 }]} entering={arrive} exiting={leave}>
        <Pressable
          accessibilityRole="button" accessibilityLabel="이모지 반응"
          accessibilityState={{ expanded: isOpen, disabled: isPending, busy: isPending }}
          disabled={isPending}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          onPress={() => { selected.current = false; setIsOpen(true); }}
        >
          {isPending ? <ActivityIndicator size="small" color={colors.accent} />
            : <Glyph name="smile" size={25} color={colors.accent} />}
        </Pressable>
      </Animated.View>
      {isOpen && <Sheet title="이 순간의 기분은?" onClose={close}>
        <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          <View style={styles.meta}>
            <View style={styles.stamp}>
              <Glyph name="wave" size={15} color={colors.accent} />
              <Text style={styles.time}>{stamp}</Text>
            </View>
            <Text style={styles.detail}>이 구간을 듣는 사람에게도 보여요.</Text>
          </View>
          <View style={[styles.grid, { gap, width: tile * columns + (columns - 1) * gap }]}>
            {ReactionEmojiSchema.options.map(emoji => (
              <Pressable key={emoji} accessibilityRole="button" accessibilityLabel={emoji + " 반응 보내기"}
                disabled={isPending} accessibilityState={{ disabled: isPending }}
                style={({ pressed }) => [styles.tile, { width: tile }, pressed && styles.pressed]}
                onPress={() => choose(emoji)}>
                <Text style={styles.emoji} maxFontSizeMultiplier={1.14}>{emoji}</Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>
      </Sheet>}
    </>
  );
}
