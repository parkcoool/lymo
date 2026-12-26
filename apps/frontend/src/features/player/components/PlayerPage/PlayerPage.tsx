import { useUserStore } from "@/entities/auth/model/userStore";
import { useDeviceMediaStore } from "@/entities/deviceMedia/models/deviceMediaStore";
import { useSettingStore } from "@/entities/setting/models/settingStore";
import { SessionConfirmed } from "@/shared/hooks/usePlayerQueriesEnabled";
import { useSyncStore } from "@/shared/models/syncStore";

import ErrorIndicator from "../ErrorIndicator";
import PlayerView from "../PlayerView";

import FromDevice from "./FromDevice";
import FromManual from "./FromManual";

interface PlayerPageProps {
  trackId?: string;
  source?: string;
}

export default function PlayerPage({ trackId, source }: PlayerPageProps) {
  const { user, authError, retryAuth } = useUserStore();
  const { isSynced } = useSyncStore();
  const { ready, loadError, retryLoad } = useSettingStore();
  const { deviceMedia, observing, retryObservation } = useDeviceMediaStore();

  if (!user && authError) {
    return <ErrorIndicator error={new Error("Lymo에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.")} retry={async () => retryAuth()} />;
  }
  if (loadError) {
    return <ErrorIndicator error={new Error("저장된 설정을 불러오지 못했어요.")} retry={async () => retryLoad()} />;
  }
  if (!user || !ready) return <PlayerView isCompleted={false} />;
  if (typeof trackId === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(trackId)) {
    return <FromManual key={trackId} trackId={trackId} />;
  }
  if (source === "device" && isSynced) {
    if (deviceMedia?.manualOnly) return (
      <ErrorIndicator
        suggestion={{ title: deviceMedia.title }}
        error={new Error("재생 중인 곡의 가수 정보가 없어요. 제목으로 직접 찾아보세요.")}
      />
    );
    if (deviceMedia) return (
      <SessionConfirmed.Provider value={!observing}>
        <FromDevice key={deviceMedia.sessionKey} {...deviceMedia} />
      </SessionConfirmed.Provider>
    );
    if (observing) return <PlayerView isCompleted={false} />;
    return (
      <ErrorIndicator
        error={new Error("재생 중인 곡을 찾을 수 없어요. 음악을 재생하고 다시 시도해주세요.")}
        retry={async () => retryObservation()}
      />
    );
  }

  return <ErrorIndicator error={new Error("이 링크에 곡 정보가 없어요. 홈에서 곡을 열어주세요.")} />;
}
