import { Alert } from "react-native";

import MediaNotificationListenerModule from "modules/media-notification-listener";

export function requestMediaAccess() {
  Alert.alert(
    "재생 중인 곡을 연결할까요?",
    "알림 접근 권한으로 기기의 음악 재생 정보를 확인해요. 가사와 해석을 찾기 위해 곡 제목, 가수, 재생 길이를 서버로 보내요.\n\n인사이트 알림을 켜면 앱을 닫은 뒤에도 이 정보를 보내요. 직접 검색할 때는 이 권한이 필요 없어요.",
    [{ text: "나중에", style: "cancel" }, { text: "알림 접근 설정", onPress: () =>
      MediaNotificationListenerModule.openNotificationListenerSettings() }]
  );
}
