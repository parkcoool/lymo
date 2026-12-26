import { useQuery } from "@tanstack/react-query";

import MediaNotificationListenerModule from "modules/media-notification-listener";

const CHECK_INTERVAL_MS = 5000;

/**
 * 알림 접근 권한 부여 여부를 주기적으로 확인하는 훅
 * @returns 권한 부여 여부
 */
export default function useCheckNotificationListenerPermission(poll = false) {
  const { data: granted } = useQuery({
    queryKey: ["notification-listener-permission"],
    queryFn: () => {
      return MediaNotificationListenerModule.hasNotificationListenerPermission();
    },
    refetchInterval: poll ? CHECK_INTERVAL_MS : false,
    refetchOnWindowFocus: "always",
    staleTime: CHECK_INTERVAL_MS,
    initialData: false,
    initialDataUpdatedAt: 0,
  });

  return granted;
}
