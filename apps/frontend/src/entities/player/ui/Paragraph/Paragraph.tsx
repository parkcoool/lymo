import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import type { GroundedFact } from "@lymo/schemas/doc";
import { memo, useEffect } from "react";
import { View, Text } from "react-native";
import Animated, {
  Easing,
  LinearTransition,
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  interpolateColor,
  FadeOutUp,
  FadeInUp,
} from "react-native-reanimated";

import { useSettingStore } from "@/entities/setting/models/settingStore";
import { colors } from "@/shared/constants/colors";

import GroundedSources from "../GroundedSources/GroundedSources";

import { styles } from "./styles";

interface ParagraphProps {
  note: string | null;
  facts?: GroundedFact[];
  active: boolean;
  children: React.ReactNode;
}

const Paragraph = memo(({ note, facts, active, children }: ParagraphProps) => {
  const { setting } = useSettingStore();

  const parsedNote = note === "null" ? null : note;

  const actuallyActive = active && parsedNote !== null && setting.showSectionNotes;

  const progress = useSharedValue(actuallyActive ? 1 : 0);

  useEffect(() => {
    progress.value = withTiming(actuallyActive ? 1 : 0, {
      duration: 300,
      easing: Easing.inOut(Easing.quad),
    });
  }, [actuallyActive, progress]);

  const animatedStyle = useAnimatedStyle(() => {
    const backgroundColor = interpolateColor(
      progress.value,
      [0, 1],
      ["transparent", `${colors.white}20`]
    );

    return { backgroundColor };
  });

  return (
    <Animated.View
      style={[styles.wrapper, animatedStyle]}
      layout={LinearTransition.duration(300).springify()}
    >
      {/* 문단 해석 */}
      {setting.showSectionNotes && parsedNote && (
        <Animated.View
          style={styles.noteWrapper}
          entering={FadeInUp.duration(300)}
          exiting={FadeOutUp.duration(300)}
        >
          <View style={styles.noteContent}>
            <View style={styles.noteHeader}>
              <MaterialIcons name="lightbulb" size={20} style={styles.noteIcon} />
              <Text style={styles.noteTitle}>이해하기</Text>
            </View>

            <Text style={styles.note}>{parsedNote}</Text>
            <GroundedSources facts={facts} lightBackground />
          </View>
        </Animated.View>
      )}

      {/* 문장 */}
      <Animated.View
        style={styles.sentenceContainer}
        layout={LinearTransition.duration(300).springify()}
      >
        {children}
      </Animated.View>
    </Animated.View>
  );
});

Paragraph.displayName = "Paragraph";

export default Paragraph;
