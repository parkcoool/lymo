import { View, Text, TouchableOpacity } from "react-native";

import MediaInsightServiceModule from "modules/media-insight-service";

import useCheckNotificationListenerPermission from "@/entities/deviceMedia/hooks/useCheckNotificationListenerPermission";
import useCheckNotificationPermission from "@/entities/deviceMedia/hooks/useCheckNotificationPermission";
import { requestMediaAccess } from "@/entities/deviceMedia/requestMediaAccess";
import InsightPreview from "@/entities/home/ui/InsightPreview";
import { useSettingStore } from "@/entities/setting/models/settingStore";
import type { Setting } from "@/entities/setting/models/types";
import getNotificationFrequencyText from "@/entities/setting/utils/getNotificationFrequencyText";
import Glyph from "@/shared/components/Glyph";
import { colors } from "@/shared/constants/colors";

import SettingsStatus from "../SettingsStatus";

import Option from "./Option";
import { styles } from "./styles";

const OPTIONS = [
  { value: "always", description: "이야기가 준비된 곡마다 받아요." },
  { value: "normal", description: "흥미로운 이야기가 있으면 받아요." },
  { value: "minimal", description: "특별한 이야기가 있을 때만 받아요." },
  { value: "never", description: "알림과 백그라운드 전송을 멈춰요." },
] as const;

export default function Content() {
  const { updateSetting, setting, ready, loadError, retryLoad } = useSettingStore();
  const granted = useCheckNotificationPermission();
  const hasMediaAccess = useCheckNotificationListenerPermission();

  const handleChange = (value: NonNullable<Setting["notificationFrequency"]>) => {
    updateSetting((previous) => ({
      ...previous,
      notificationFrequency: value,
      insightConsent: value !== "never",
    }));
    if (!granted && value !== "never") MediaInsightServiceModule.requestPostNotificationPermission();
  };

  if (!ready) return <SettingsStatus retry={loadError ? retryLoad : undefined} />;

  return (
    <>
      <Text style={styles.description}>알림을 켜면 앱을 닫아도 곡 제목, 가수, 재생 길이를 서버로 보내요. 해석이 있는 곡만 알려 드려요.</Text>
      <InsightPreview />
      <View style={styles.optionContainer} accessibilityRole="radiogroup">
        {OPTIONS.map(({ value, description }) => {
          const selected = setting.insightConsent ? setting.notificationFrequency : "never";
          return (
            <Option
              key={value}
              title={getNotificationFrequencyText(value)}
              description={description}
              value={selected === value}
              onPress={() => handleChange(value)}
            />
          );
        })}
      </View>
      {!hasMediaAccess && (
        <View style={styles.permissionContainer}>
          <Text style={styles.description}>곡을 감지하려면 알림 접근 권한이 필요해요.</Text>
          <TouchableOpacity accessibilityRole="button" style={styles.button} onPress={requestMediaAccess}>
            <Text style={styles.buttonText}>알림 접근 설정 열기</Text>
            <Glyph name="upRight" color={colors.accent} size={17} />
          </TouchableOpacity>
        </View>
      )}
      {!granted && (
        <View style={styles.permissionContainer}>
          <Text style={styles.description}>알림을 받으려면 시스템에서 앱 알림과 인사이트 알림 채널을 켜 주세요.</Text>
          <TouchableOpacity accessibilityRole="button" style={styles.button}
            onPress={() => MediaInsightServiceModule.openNotificationSettings()}>
            <Text style={styles.buttonText}>시스템 알림 설정 열기</Text>
            <Glyph name="upRight" color={colors.accent} size={17} />
          </TouchableOpacity>
        </View>
      )}
    </>
  );
}
