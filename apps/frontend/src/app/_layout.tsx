import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { AppState, AppStateStatus, Platform, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { visit } from "@/entities/activity/activityStore";
import { UserProvider } from "@/entities/auth/model/userStore";
import { DeviceMediaProvider } from "@/entities/deviceMedia/models/deviceMediaStore";
import SyncDeviceMediaProvider from "@/entities/deviceMedia/ui/SyncDeviceMediaProvider";
import { ShelfProvider } from "@/entities/library/ShelfProvider";
import { SettingProvider } from "@/entities/setting/models/settingStore";
import PromptHost from "@/shared/components/Prompt";
import { colors } from "@/shared/constants/colors";
import { WindowFocusProvider } from "@/shared/hooks/useWindowFocus";
import { SyncProvider } from "@/shared/models/syncStore";

import "@/core/firestore";
import "@/core/functions";
import "@/core/auth";
import "@/core/database";

void SplashScreen.preventAutoHideAsync().catch(() => {});
const queryClient = new QueryClient();
const fonts = {
  Pretendard: require("../../assets/fonts/Pretendard-Regular.otf"),
  PretendardSemiBold: require("../../assets/fonts/Pretendard-SemiBold.otf"),
  PretendardBold: require("../../assets/fonts/Pretendard-Bold.otf"),
  PlusJakartaExtraBold: require("../../assets/fonts/PlusJakartaSans-ExtraBold.ttf"),
  InstrumentSerif: require("../../assets/fonts/InstrumentSerif-Regular.ttf"),
  InstrumentSerifItalic: require("../../assets/fonts/InstrumentSerif-Italic.ttf"),
};

function onAppStateChange(status: AppStateStatus) {
  if (Platform.OS !== "web") {
    focusManager.setFocused(status === "active");
    if (status === "active") visit();
  }
}

export default function RootLayout() {
  const [loaded, fontError] = useFonts(fonts);
  useEffect(() => {
    if (loaded || fontError) void SplashScreen.hideAsync().catch(() => {});
  }, [loaded, fontError]);
  useEffect(() => {
    onAppStateChange(AppState.currentState);
    const subscription = AppState.addEventListener("change", onAppStateChange);
    return () => subscription.remove();
  }, []);

  if (!loaded && !fontError) return null;
  return (
    <QueryClientProvider client={queryClient}>
      <SafeAreaProvider>
        <UserProvider>
          <SettingProvider>
            <DeviceMediaProvider>
              <SyncProvider>
                <GestureHandlerRootView>
                  <BottomSheetModalProvider>
                    <SyncDeviceMediaProvider>
                      <View
                        style={{
                          flex: 1,
                          position: "relative",
                          backgroundColor: colors.background,
                        }}
                      >
                        <WindowFocusProvider>
                          <ShelfProvider>
                            <Stack screenOptions={{ contentStyle: { backgroundColor: colors.background } }}>
                              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                            </Stack>
                          </ShelfProvider>
                          <PromptHost />
                        </WindowFocusProvider>
                      </View>
                    </SyncDeviceMediaProvider>
                  </BottomSheetModalProvider>
                </GestureHandlerRootView>
              </SyncProvider>
            </DeviceMediaProvider>
          </SettingProvider>
        </UserProvider>

        <StatusBar style="light" translucent backgroundColor="transparent" />
      </SafeAreaProvider>
    </QueryClientProvider>
  );
}
