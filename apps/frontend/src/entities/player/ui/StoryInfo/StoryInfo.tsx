import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import type { BaseStoryFields } from "@lymo/schemas/doc";
import { Text, View } from "react-native";

import { colors } from "@/shared/constants/colors";
import formatRelativeTime from "@/shared/utils/formatRelativeTime";

import Favorite from "./Favorite";
import { styles } from "./styles";

export default function StoryInfo({ story, isCompleted }: {
  story: { id: string; data: BaseStoryFields }; isCompleted: boolean;
}) {
  const { data } = story;
  const bot = data.userId === "bot";
  return <View style={styles.wrapper}>
    <View style={styles.byline}>
      <View style={styles.top}>
        <MaterialIcons name={bot ? "auto-awesome" : "person-outline"} size={16} color={colors.accent} />
        <Text style={styles.author} numberOfLines={1}>{bot ? "AI 해석" : data.userName + "의 해석"}</Text>
        {isCompleted && <Text style={styles.statText} numberOfLines={1}>
          {formatRelativeTime(data.updatedAt)} 전 · 조회 {data.stats.viewCount.toLocaleString()}회
        </Text>}
      </View>
      {bot && <Text style={styles.warning}>AI 해석에는 부정확한 내용이 있을 수 있어요.</Text>}
    </View>
    {isCompleted && <Favorite storyId={story.id} favoriteCount={data.stats.favoriteCount} />}
  </View>;
}
