import { Pressable, StyleSheet, Text, View } from "react-native";

import Notice from "@/shared/components/Notice";
import { showPrompt } from "@/shared/components/Prompt";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

import { useShelf } from "./ShelfProvider";

export default function ShelfIssue() {
  const { corrupt, retry, resetCorrupt } = useShelf();
  if (!corrupt) return <Notice title="보관함을 열지 못했어요" onPress={retry} />;
  return <View style={styles.container}>
    <Notice title="보관함 파일이 손상됐어요"
      message={"다시 읽어도 열리지 않으면\n이 기기의 보관함을 초기화해 주세요.\n좋아요는 그대로 남아요."}
      action="다시 읽기" onPress={retry} />
    <Pressable accessibilityRole="button" onPress={() => showPrompt({
      title: "보관함을 초기화할까요?", tone: "remove", confirm: "보관함 초기화",
      message: "저장한 가사와 표현을 모두 지워요.\n최근 기록도 지우고 기록을 꺼요.\n한 번 지우면 되돌릴 수 없어요.",
      onConfirm: resetCorrupt,
    })} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
      <Text style={styles.label}>보관함 초기화</Text>
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  container: { alignItems: "center", paddingBottom: 20 },
  action: { minHeight: 48, justifyContent: "center", paddingHorizontal: 16, marginTop: -22 },
  label: { fontFamily: face.medium, fontSize: 15, color: colors.danger },
  pressed: { opacity: 0.6 },
});
