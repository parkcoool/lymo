import { View, Text, TouchableOpacity } from "react-native";

import useSyncControl from "../../hooks/useSyncControl";

import Controller from "./Controller";
import { styles } from "./styles";

export default function SyncSetting({ trackId }: { trackId?: string }) {

  const syncControl = useSyncControl(trackId);
  if (!trackId) return null;

  const { value, handlers } = syncControl;
  const seconds = (Math.abs(value) / 1000).toFixed(1);
  const direction = value === 0 ? "원래 시간에 표시" : value > 0 ? "앞당겨 표시" : "늦춰 표시";

  return (
    <View style={styles.content}>
      <View style={styles.indicator} accessible accessibilityLabel={seconds + "초 " + direction}
        accessibilityLiveRegion="polite">
        <Text style={styles.time}>{seconds}<Text style={styles.unit}> 초</Text></Text>
        <Text style={styles.direction}>{direction}</Text>
      </View>

      <View style={styles.bottom}>
        <Controller value={value} {...handlers} />

        <View style={styles.labels}>
          <Text style={styles.label}>더 늦게</Text>
          <Text style={styles.label}>더 빠르게</Text>
        </View>
        <Text style={styles.tip}>가사가 늦게 나오면 +를 눌러요.{"\n"}한 번에 0.1초씩 바뀌어요.</Text>
        <View style={styles.resetButtonWrapper}>
          <TouchableOpacity accessibilityRole="button" style={styles.resetButton} onPress={handlers.onReset}>
            <Text style={styles.resetButtonText}>원래대로</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}
