import { ScrollView, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import Content from "./Content";
import { styles } from "./styles";

export default function InsightSettingPage() {
  return (
    <SafeAreaView style={styles.container} edges={["left", "right", "bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>곡 이야기를 알림으로 받아 보세요</Text>
        <Content />
      </ScrollView>
    </SafeAreaView>
  );
}
