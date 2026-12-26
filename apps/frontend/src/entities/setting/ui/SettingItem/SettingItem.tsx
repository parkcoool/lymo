import { Text, TouchableOpacity, useWindowDimensions, View } from "react-native";

import Glyph from "@/shared/components/Glyph";
import { colors } from "@/shared/constants/colors";

import { styles } from "./styles";

interface SettingItemProps {
  icon: React.ReactNode;
  title: string;
  description?: string;
  onPress?: () => void;
  disabled?: boolean;
}

export default function SettingItem({ icon, title, description, onPress, disabled }: SettingItemProps) {
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 360;
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityValue={description ? { text: description } : undefined}
      accessibilityState={{ disabled }}
      style={[styles.wrapper, disabled && styles.disabledWrapper]}
      onPress={onPress}
      disabled={disabled}
    >
      {icon}
      <View style={styles.left}>
        <Text style={styles.title}>{title}</Text>
        {stacked && !!description && <Text style={styles.description}>{description}</Text>}
      </View>
      {!stacked && !!description && <Text style={styles.value}>{description}</Text>}
      <Glyph name="next" color={colors.onBackgroundSubtle} size={17} />
    </TouchableOpacity>
  );
}
