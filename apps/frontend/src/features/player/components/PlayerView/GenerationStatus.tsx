import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { useSettingStore } from "@/entities/setting/models/settingStore";
import type { SectionNotesStatus } from "@/entities/story/utils/storyPresentation";
import { colors } from "@/shared/constants/colors";

export interface GenerationStatusProps {
  translationsReady: boolean;
  sectionNotesStatus: SectionNotesStatus;
  requestFailed: boolean;
  retryAll: () => void;
  retrySectionNotes?: () => void;
}

export default function GenerationStatus({
  translationsReady,
  sectionNotesStatus,
  requestFailed,
  retryAll,
  retrySectionNotes,
}: GenerationStatusProps) {
  const { setting } = useSettingStore();

  if (requestFailed) {
    return (
      <StatusRow message="나머지 해석을 만들지 못했어요." action="다시 시도" onPress={retryAll} />
    );
  }

  const showNotesStatus = setting.showSectionNotes && sectionNotesStatus !== "READY";
  if (translationsReady && !showNotesStatus) return null;

  return (
    <View style={styles.wrapper}>
      {!translationsReady && <StatusRow message="가사 번역을 만들고 있어요." loading />}
      {showNotesStatus && (
        sectionNotesStatus === "FAILED"
          ? <StatusRow message="문단 해설을 만들지 못했어요." action="문단 해설 다시 시도" onPress={retrySectionNotes} />
          : <StatusRow message="문단 해설을 만들고 있어요." loading />
      )}
    </View>
  );
}

function StatusRow({ message, loading, action, onPress }: {
  message: string;
  loading?: boolean;
  action?: string;
  onPress?: () => void;
}) {
  return (
    <View style={styles.row}>
      <View style={styles.message}>
        {loading && <ActivityIndicator size="small" color={colors.onBackgroundSubtle} />}
        <Text accessibilityLiveRegion="polite" style={styles.text}>{message}</Text>
      </View>
      {onPress && (
        <Pressable accessibilityRole="button" style={styles.button} onPress={onPress}>
          <Text style={styles.action}>{action}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 4 },
  row: { paddingHorizontal: 16, gap: 4 },
  message: { flexDirection: "row", alignItems: "center", gap: 8 },
  text: { color: colors.onBackgroundSubtle, flexShrink: 1 },
  button: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
  action: { color: colors.onBackground, fontWeight: "600" },
});
