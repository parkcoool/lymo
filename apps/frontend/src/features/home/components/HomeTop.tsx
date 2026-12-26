import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { router } from "expo-router";
import { useRef } from "react";

import MediaInsightServiceModule from "modules/media-insight-service";

import { localActivity } from "@/entities/activity/activityStore";
import useCheckNotificationListenerPermission from "@/entities/deviceMedia/hooks/useCheckNotificationListenerPermission";
import { useDeviceMediaStore } from "@/entities/deviceMedia/models/deviceMediaStore";
import DeviceMedia from "@/entities/home/ui/DeviceMedia";
import InsightBottomSheet from "@/entities/home/ui/InsightBottomSheet";
import NoDeviceMedia from "@/entities/home/ui/NoDeviceMedia";
import NotificationAccessRequired from "@/entities/home/ui/NotificationAccessRequired";
import { useSettingStore } from "@/entities/setting/models/settingStore";
import { useSyncStore } from "@/shared/models/syncStore";

import TrackListStatus from "./TrackListStatus";

export default function HomeTop() {
  const { deviceMedia, observing, observationError, retryObservation } = useDeviceMediaStore();
  const granted = useCheckNotificationListenerPermission();
  const { setting, ready, loadError, retryLoad, updateSetting } = useSettingStore();
  const { setIsSynced } = useSyncStore();
  const consentSheet = useRef<BottomSheetModal>(null);
  const awaitingChoice = useRef(false);

  const connect = () => {
    setIsSynced(true);
    localActivity("connect");
    router.push({ pathname: "/player", params: { source: "device" } });
  };

  const handleConnect = () => {
    if (!ready || awaitingChoice.current) return;
    if (setting.notificationFrequency === undefined) {
      const sheet = consentSheet.current;
      if (!sheet) return;
      awaitingChoice.current = true;
      sheet.present();
      return;
    }
    connect();
  };

  const handleChoice = (enableAlerts: boolean) => {
    if (!awaitingChoice.current) return;
    awaitingChoice.current = false;

    const canChoose = setting.notificationFrequency === undefined;
    if (canChoose) {
      updateSetting((previous) =>
        previous.notificationFrequency !== undefined
          ? previous
          : {
              ...previous,
              insightConsent: enableAlerts,
              notificationFrequency: enableAlerts ? "normal" : "never",
            }
      );
    }
    connect();
    if (canChoose && enableAlerts) MediaInsightServiceModule.requestPostNotificationPermission();
  };

  let content = <NoDeviceMedia />;
  if (!granted) {
    content = <NotificationAccessRequired />;
  } else if (observationError) {
    content = <TrackListStatus header message="기기 음악 감지를 시작하지 못했어요." onRetry={retryObservation} />;
  } else if (observing) {
    content = <TrackListStatus header />;
  } else if (deviceMedia) {
    content = (
      <DeviceMedia deviceMedia={deviceMedia} onConnect={handleConnect} connectDisabled={!ready} />
    );
  }

  return (
    <>
      {content}
      {granted && deviceMedia && loadError && (
        <TrackListStatus message="저장된 설정을 불러오지 못했어요." onRetry={retryLoad} />
      )}
      <InsightBottomSheet modalRef={consentSheet} onChoice={handleChoice} />
    </>
  );
}
