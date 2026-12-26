import MediaNotificationListenerModule from "modules/media-notification-listener";

import { showPrompt } from "@/shared/components/Prompt";

export function requestMediaAccess() {
  showPrompt({
    title: "듣고 있는 곡을 연결할까요?",
    message: "알림 접근을 허용하면 지금 듣는 곡을 확인해요. 가사와 해석을 찾기 위해 곡 제목, 가수, 재생 길이를 서버로 보내요.\n\n인사이트 알림을 켜면 앱을 닫은 동안에도 같은 정보를 보내요.",
    tone: "connect", icon: "headphones", confirm: "알림 접근 설정", cancel: "나중에",
    onConfirm: () => MediaNotificationListenerModule.openNotificationListenerSettings(),
  });
}
