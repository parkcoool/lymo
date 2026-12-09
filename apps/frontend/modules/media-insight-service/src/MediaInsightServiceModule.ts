import { NativeModule, requireNativeModule } from "expo";

import type { MediaInsightServiceModuleEvents, NotificationFrequency } from "./MediaInsightService.types";

declare class MediaInsightServiceModule extends NativeModule<MediaInsightServiceModuleEvents> {
  applySettings(enabled: boolean, frequency: NotificationFrequency, language: string): void;
  getInsightConsent(): boolean;
  getNotificationFrequency(): NotificationFrequency | null;
  hasPostNotificationPermission(): boolean;
  requestPostNotificationPermission(): void;
  openNotificationSettings(): void;
  setDebugEmulatorHost(host: string): void;
}

export default requireNativeModule<MediaInsightServiceModule>("MediaInsightService");
