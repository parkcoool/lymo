import type { BaseStoryFields } from "@lymo/schemas/doc";
import { Pressable, Text, View } from "react-native";

import Glyph from "@/shared/components/Glyph";
import { colors } from "@/shared/constants/colors";
import formatRelativeTime from "@/shared/utils/formatRelativeTime";

import { styles } from "./styles";

export default function StoryInfo({ story, isCompleted, onReport }: {
  onReport?: () => void;
  story: { id: string; data: BaseStoryFields }; isCompleted: boolean;
}) {
  const { data } = story;
  const bot = data.userId === "bot";
  return <View style={styles.wrapper}>
    <View style={styles.top}>
      <Glyph name={bot ? "spark" : "details"} size={15} color={colors.accent} />
      <Text style={styles.author} numberOfLines={1}>{bot ? "AI 해석" : data.userName + "의 해석"}</Text>
      {isCompleted && <Text style={styles.statText}>
        {formatRelativeTime(data.updatedAt)} 전 · 조회 {data.stats.viewCount.toLocaleString()}회
      </Text>}
    </View>
    {bot && <Text style={styles.warning}>AI 해석에는 부정확한 내용이 있을 수 있어요.</Text>}
    {onReport && <Pressable accessibilityRole="button" onPress={onReport}
      style={({ pressed }) => [styles.report, pressed && { opacity: 0.6 }]}>
      <Glyph name="flag" color={colors.onBackgroundSubtle} size={16} />
      <Text style={styles.statText}>AI 해석 신고</Text>
    </Pressable>}
  </View>;
}
