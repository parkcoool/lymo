import MediaNotificationListenerModule from "modules/media-notification-listener";

import { showPrompt } from "@/shared/components/Prompt";

export function requestMediaAccess() {
  showPrompt({
    title: "듣고 있는 곡을 연결할까요?",
    message: "알림 접근을 허용하면 재생 중인 곡을 확인해요. 가사와 해석을 찾으려고 곡명과 가수, 곡 길이를 서버로 보내요.\n\n인사이트 알림을 켜면 앱을 닫아도 같은 정보를 보내요.",
    tone: "connect", icon: "headphones", confirm: "알림 접근 설정", cancel: "나중에",
    onConfirm: () => MediaNotificationListenerModule.openNotificationListenerSettings(),
  });
}
