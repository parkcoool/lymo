import { ScrollView, TouchableOpacity, View, Text } from "react-native";

import Glyph from "@/shared/components/Glyph";
import Sheet from "@/shared/components/Sheet";
import { colors } from "@/shared/constants/colors";

import InsightPreview from "../InsightPreview";

import { styles } from "./styles";

interface InsightBottomSheetProps {
  visible: boolean;
  onChoice: (enableAlerts?: boolean) => void;
}

export default function InsightBottomSheet({ visible, onChoice }: InsightBottomSheetProps) {
  if (!visible) return null;
  return <Sheet title="곡 이야기를 알림으로 받을까요?" onClose={() => onChoice()}>
    <ScrollView contentContainerStyle={styles.content}>
      <Text textBreakStrategy="balanced" style={styles.description}>
        알림을 켜면 앱을 닫아도 재생 중인 곡의 제목과 가수, 길이를 서버로 보내요. 언제든 설정에서 끌 수 있어요.
      </Text>
      <InsightPreview />
      <View style={styles.footer}>
        <TouchableOpacity accessibilityRole="button" style={styles.button} onPress={() => onChoice(true)}>
          <Glyph name="bell" size={19} color={colors.accentInk} />
          <Text style={styles.buttonText}>알림 켜고 연동</Text>
        </TouchableOpacity>
        <TouchableOpacity accessibilityRole="button" style={[styles.button, styles.secondaryButton]} onPress={() => onChoice(false)}>
          <Text style={[styles.buttonText, styles.secondaryText]}>알림 없이 연동</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  </Sheet>;
}
