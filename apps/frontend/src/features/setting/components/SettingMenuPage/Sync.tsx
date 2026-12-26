import { router } from "expo-router";

import MediaNotificationListenerModule from "modules/media-notification-listener";

import useCheckNotificationListenerPermission from "@/entities/deviceMedia/hooks/useCheckNotificationListenerPermission";
import { requestMediaAccess } from "@/entities/deviceMedia/requestMediaAccess";
import { useSettingStore } from "@/entities/setting/models/settingStore";
import { SettingItem, SettingToggleItem } from "@/entities/setting/ui/SettingItem";
import getNotificationFrequencyText from "@/entities/setting/utils/getNotificationFrequencyText";
import Glyph from "@/shared/components/Glyph";

export default function Sync() {
  const { setting } = useSettingStore();
  const granted = useCheckNotificationListenerPermission();

  const handleToggle = () => {
    if (granted) MediaNotificationListenerModule.openNotificationListenerSettings();
    else requestMediaAccess();
  };

  const handleUpdateInsightNotification = () => {
    router.push("/setting/insight");
  };

  return (
    <>
      {/* 기기 음악 연동 */}
      <SettingToggleItem
        icon={<Glyph name="headphones" size={22} />}
        title="기기 음악 연동"
        description={granted ? "기기에서 재생 중인 곡을 감지해요" : "알림 접근 권한이 필요해요"}
        value={granted}
        onValueChange={handleToggle}
      />

      {/* 인사이트 알림 */}
      <SettingItem
        icon={<Glyph name="bell" size={22} />}
        title="인사이트 알림"
        description={getNotificationFrequencyText(setting.insightConsent ? setting.notificationFrequency : "never")}
        onPress={handleUpdateInsightNotification}
      />
    </>
  );
}
