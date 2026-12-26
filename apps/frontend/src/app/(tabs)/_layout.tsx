import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { Tabs } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors } from "@/shared/constants/colors";

export default function TabLayout() {
  const { bottom } = useSafeAreaInsets();
  return (
    <Tabs
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.background },
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.onBackgroundSubtle,
        tabBarLabelStyle: { fontSize: 12, fontWeight: "600", marginTop: 2 },
        tabBarStyle: {
          backgroundColor: colors.background, borderTopWidth: 1, borderTopColor: colors.divider,
          paddingTop: 6, height: 64 + bottom, paddingBottom: Math.max(6, bottom),
        },
      }}
    >
      <Tabs.Screen name="index" options={{
        title: "홈",
        tabBarIcon: ({ color, focused }) => <MaterialIcons name={focused ? "home" : "home-filled"} color={color} size={25} />,
      }} />
      <Tabs.Screen name="search" options={{
        title: "검색",
        tabBarIcon: ({ color }) => <MaterialIcons name="search" color={color} size={26} />,
      }} />
      <Tabs.Screen name="library" options={{
        title: "보관함",
        tabBarIcon: ({ color }) => <MaterialIcons name="bookmarks" color={color} size={23} />,
      }} />
    </Tabs>
  );
}
