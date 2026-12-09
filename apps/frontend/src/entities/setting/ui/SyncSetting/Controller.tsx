import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { TouchableOpacity, View } from "react-native";

import Slider from "./Sldier";
import { styles } from "./styles";

interface SyncControllerProps {
  value: number;
  onValueChange: (value: number) => void;
  onMinusPress: () => void;
  onMinusLongPress: () => void;
  onPlusPress: () => void;
  onPlusLongPress: () => void;
  onPressOut: () => void;
}

export default function Controller({
  value,
  onValueChange,
  onMinusPress,
  onMinusLongPress,
  onPlusPress,
  onPlusLongPress,
  onPressOut,
}: SyncControllerProps) {
  return (
    <View style={styles.controller} collapsable={false}>
      {/* 감소 버튼 */}
      <TouchableOpacity
        style={styles.arrowButton}
        accessibilityRole="button"
        accessibilityLabel="가사를 0.1초 늦추기"
        onPress={onMinusPress}
        onLongPress={onMinusLongPress}
        onPressOut={onPressOut}
      >
        <MaterialIcons name="remove" size={18} style={styles.arrowIcon} />
      </TouchableOpacity>

      {/* 슬라이더 */}
      <Slider value={value} onValueChange={onValueChange} />

      {/* 증가 버튼 */}
      <TouchableOpacity
        style={styles.arrowButton}
        accessibilityRole="button"
        accessibilityLabel="가사를 0.1초 앞당기기"
        onPress={onPlusPress}
        onLongPress={onPlusLongPress}
        onPressOut={onPressOut}
      >
        <MaterialIcons name="add" size={18} style={styles.arrowIcon} />
      </TouchableOpacity>
    </View>
  );
}
