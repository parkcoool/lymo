import { requireOptionalNativeModule } from "expo";
import { AndroidHaptics } from "expo-haptics";
import { Platform } from "react-native";

// The SDK 54 JS wrapper drops the native promise. Observe it directly so a
// device with no haptic engine cannot turn a harmless tap into an app error.
const engine = requireOptionalNativeModule<{
  performHapticsAsync(type: AndroidHaptics): Promise<void>;
}>("ExpoHaptics");

export function feedback(event: "save" | "remove" | "tick") {
  if (!engine || Platform.OS !== "android") return;
  const type = event === "tick" ? AndroidHaptics.Segment_Frequent_Tick :
    event === "save" ? AndroidHaptics.Toggle_On : AndroidHaptics.Toggle_Off;
  const legacy = event === "tick" ? AndroidHaptics.Clock_Tick : AndroidHaptics.Virtual_Key;
  void engine.performHapticsAsync(Platform.Version >= 34 ? type : legacy).catch(() => {});
}
