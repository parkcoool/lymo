import { Text, TouchableOpacity, View } from "react-native";

import Glyph, { type IconName } from "@/shared/components/Glyph";
import { colors } from "@/shared/constants/colors";

import { styles } from "./styles";

interface MenuItemProps {
  icon: IconName;
  label: string;
  content?: string;
  onPress?: () => void;
}

export default function MenuItem({ icon, label, content, onPress }: MenuItemProps) {
  return (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityValue={content ? { text: content } : undefined}
      style={styles.itemWrapper}
      onPress={onPress}
    >
      <View style={styles.itemLeft}>
        <Glyph name={icon} size={22} />
        <Text style={styles.itemText}>{label}</Text>
      </View>
      <View style={styles.itemRight}>
        {content && <Text style={styles.itemContent}>{content}</Text>}
        <Glyph name="next" size={18} color={colors.onBackgroundSubtle} />
      </View>
    </TouchableOpacity>
  );
}
