import { View, Text, TouchableOpacity } from "react-native";

import getSyncText from "@/entities/setting/utils/getSyncText";

import useSyncControl from "../../hooks/useSyncControl";

import Controller from "./Controller";
import { styles } from "./styles";

export default function SyncSetting({ trackId }: { trackId?: string }) {

  const syncControl = useSyncControl(trackId);
  if (!trackId) return null;

  const { value, handlers } = syncControl;

  return (
    <View style={styles.content}>
      <Text style={styles.title}>곡별 가사 싱크</Text>
      <Text style={styles.syncIndicatorText} accessibilityLiveRegion="polite">
        {value === 0 ? "가사를 원래대로 하이라이트" : `가사를 ${getSyncText(value)} 하이라이트`}
      </Text>

      <View style={styles.bottom}>
        {/* 버튼 및 슬라이더 */}
        <Controller value={value} {...handlers} />

        <View style={styles.labels}>
          <Text style={styles.label}>더 늦게</Text>
          <Text style={styles.label}>더 빠르게</Text>
        </View>
        <Text style={styles.tip}>한 번 누르면 0.1초씩 바뀌어요.{"\n"}길게 누르면 더 빠르게 조절할 수 있어요.</Text>
        <View style={styles.resetButtonWrapper}>
          <TouchableOpacity accessibilityRole="button" style={styles.resetButton} onPress={handlers.onReset}>
            <Text style={styles.resetButtonText}>원래대로</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}
