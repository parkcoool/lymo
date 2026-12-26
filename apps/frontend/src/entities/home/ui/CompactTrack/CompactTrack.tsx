import { LinearGradient } from "expo-linear-gradient";
import { Image, Text, TouchableOpacity, View } from "react-native";

import { styles } from "./styles";

interface CompactTrackProps {
  albumArt: string;
  title: string;
  onPress?: () => void;
}

export default function CompactTrack({ albumArt, title, onPress }: CompactTrackProps) {
  const artwork = albumArt?.trim();

  return (
    <TouchableOpacity accessibilityRole="link" accessibilityLabel={title} style={styles.wrapper} onPress={onPress}>
      {artwork ? (
        <Image source={{ uri: artwork }} style={styles.albumArt} />
      ) : (
        <View style={styles.albumArt} />
      )}
      <LinearGradient colors={["transparent", "rgba(0, 0, 0, 0.8)"]} style={styles.overlay}>
        <Text numberOfLines={2} style={styles.title}>
          {title}
        </Text>
      </LinearGradient>
    </TouchableOpacity>
  );
}
