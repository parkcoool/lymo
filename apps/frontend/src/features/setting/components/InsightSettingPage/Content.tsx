import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { View, Text, TouchableOpacity } from "react-native";

import MediaInsightServiceModule from "modules/media-insight-service";
import MediaNotificationListenerModule from "modules/media-notification-listener";

import useCheckNotificationListenerPermission from "@/entities/deviceMedia/hooks/useCheckNotificationListenerPermission";
import useCheckNotificationPermission from "@/entities/deviceMedia/hooks/useCheckNotificationPermission";
import InsightAnimation from "@/entities/home/ui/InsightAnimation";
import { useSettingStore } from "@/entities/setting/models/settingStore";
import type { Setting } from "@/entities/setting/models/types";
import getNotificationFrequencyText from "@/entities/setting/utils/getNotificationFrequencyText";

import SettingsStatus from "../SettingsStatus";

import Option from "./Option";
import { styles } from "./styles";

const OPTIONS = [
  { value: "always", description: "가능한 곡의 인사이트 알림을 항상 받아요." },
  { value: "normal", description: "인사이트 알림을 자주 받아요." },
  { value: "minimal", description: "인사이트 알림을 가끔 받아요." },
  { value: "never", description: "인사이트 알림을 끄고 백그라운드 전송을 멈춰요." },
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
      <Text style={styles.description}>
        인사이트 알림을 켜면 앱이 백그라운드에 있을 때도 곡 제목, 가수, 재생 길이를 서버로 보내요.
      </Text>

      {!hasMediaAccess && (
        <View style={styles.permissionContainer}>
          <Text style={styles.description}>곡을 감지하려면 시스템에서 알림 접근을 허용해주세요.</Text>
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.button}
            onPress={() => MediaNotificationListenerModule.openNotificationListenerSettings()}
          >
            <Text style={styles.buttonText}>알림 접근 설정 열기</Text>
          </TouchableOpacity>
        </View>
      )}

      {!granted && (
        <>
          <InsightAnimation />
          <View style={styles.permissionContainer}>
            <Text style={styles.description}>
              알림을 받으려면 시스템에서 앱 알림과 인사이트 알림 채널을 켜주세요.
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              style={styles.button}
              onPress={() => MediaInsightServiceModule.openNotificationSettings()}
            >
              <MaterialIcons name="settings" size={20} style={styles.buttonIcon} />
              <Text style={styles.buttonText}>시스템 알림 설정 열기</Text>
            </TouchableOpacity>
          </View>
        </>
      )}

      <View style={styles.optionContainer}>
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
    </>
  );
}
