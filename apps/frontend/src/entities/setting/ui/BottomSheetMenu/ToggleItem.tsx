import { Text, TouchableOpacity, View } from "react-native";

import Glyph, { type IconName } from "@/shared/components/Glyph";
import Switch from "@/shared/components/Switch";

import { styles } from "./styles";

interface ToggleItemProps {
  icon: IconName;
  label: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
}

export default function ToggleItem({ icon, label, value, onValueChange }: ToggleItemProps) {
  const handlePress = () => {
    onValueChange(!value);
  };

  return (
    <TouchableOpacity
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      style={styles.itemWrapper}
      onPress={handlePress}
    >
      <View style={styles.itemLeft}>
        <Glyph name={icon} size={22} />
        <Text style={styles.itemText}>{label}</Text>
      </View>
      <View style={styles.itemRight}>
        <Switch value={value} />
      </View>
    </TouchableOpacity>
  );
}
