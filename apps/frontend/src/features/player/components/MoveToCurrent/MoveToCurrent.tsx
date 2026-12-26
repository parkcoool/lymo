import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { TouchableOpacity, Text, View } from "react-native";
import Animated, { SlideInDown, SlideOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { styles } from "./styles";

interface MoveToCurrentProps {
  currentIsAbove: boolean;
  onPress: () => void;
}

const slideInDown = SlideInDown.springify();
const slideOutDown = SlideOutDown.springify();

export default function MoveToCurrent({ currentIsAbove, onPress }: MoveToCurrentProps) {
  const { bottom } = useSafeAreaInsets();

  return (
    <View style={[styles.wrapper, { bottom: bottom + 20 }]}>
      <Animated.View entering={slideInDown} exiting={slideOutDown}>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="현재 가사로 이동"
          style={styles.button}
          onPress={onPress}
        >
          <MaterialIcons
            style={styles.icon}
            size={20}
            name={currentIsAbove ? "arrow-upward" : "arrow-downward"}
          />
          <Text style={styles.text}>현재 가사로 이동</Text>
        </TouchableOpacity>
      </Animated.View>
    </View>
  );
}
