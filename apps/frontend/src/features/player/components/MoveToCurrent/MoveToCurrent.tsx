import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Glyph from "@/shared/components/Glyph";
import { colors } from "@/shared/constants/colors";

import { styles } from "./styles";

interface MoveToCurrentProps {
  currentIsAbove: boolean;
  onPress: () => void;
}

export default function MoveToCurrent({ currentIsAbove, onPress }: MoveToCurrentProps) {
  const { bottom } = useSafeAreaInsets();

  return (
    <View pointerEvents="box-none" style={[styles.wrapper, { bottom: bottom + 17 }]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="현재 가사로 이동"
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        onPress={onPress}
      >
        <View style={{ transform: [{ rotate: currentIsAbove ? "-90deg" : "90deg" }] }}>
          <Glyph size={19} name="arrow" color={colors.black} />
        </View>
        <Text maxFontSizeMultiplier={1.6} style={styles.text}>현재 가사</Text>
      </Pressable>
    </View>
  );
}
