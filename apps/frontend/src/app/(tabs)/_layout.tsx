import { Tabs } from "expo-router";
import { useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Glyph from "@/shared/components/Glyph";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

export default function TabLayout() {
  const { fontScale } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  return (
    <Tabs backBehavior="history" screenOptions={{
      headerShown: false, tabBarHideOnKeyboard: true,
      sceneStyle: { backgroundColor: colors.background },
      tabBarActiveTintColor: colors.accent,
      tabBarInactiveTintColor: "#8F8F98",
      tabBarLabelStyle: { fontFamily: face.medium, fontSize: 12, marginTop: 3, letterSpacing: -0.2 },
      tabBarStyle: { backgroundColor: "#141416", borderTopColor: "#242427",
        borderTopWidth: 0.5, elevation: 0, paddingTop: 6, height: 62 + bottom + Math.round(20 * Math.max(0, fontScale - 1)) },
      tabBarItemStyle: { paddingBottom: 5 },
    }}>
      <Tabs.Screen name="index" options={{
        title: "홈",
        tabBarIcon: ({ color, focused }) => <Glyph name="home" size={24} color={color} solid={focused} />,
      }} />
      <Tabs.Screen name="search" options={{
        title: "검색",
        tabBarIcon: ({ color, focused }) => <Glyph name="search" size={25} color={color} weight={focused ? 2.6 : 1.9} />,
      }} />
      <Tabs.Screen name="library" options={{
        title: "보관함",
        tabBarIcon: ({ color, focused }) => <Glyph name="library" size={24} color={color} weight={focused ? 2.5 : 1.95} />,
      }} />
    </Tabs>
  );
}
