import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { useSettingStore } from "@/entities/setting/models/settingStore";
import type { SectionNotesStatus } from "@/entities/story/utils/storyPresentation";
import type { generationProblem } from "@/features/player/utils/playerError";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

export interface GenerationStatusProps {
  translationsReady: boolean;
  sectionNotesStatus: SectionNotesStatus;
  requestFailed: boolean;
  error?: Error;
  retryAll: () => void;
  retrySectionNotes?: () => void;
}

export default function GenerationStatus({
  translationsReady, sectionNotesStatus, failure, onSearch, retryAll, retrySectionNotes,
}: GenerationStatusProps & { failure?: ReturnType<typeof generationProblem>; onSearch: () => void }) {
  const { setting } = useSettingStore();
  const notesVisible = setting.showSectionNotes && setting.readingMode !== "listen";
  if (failure) {
    return <StatusRow message={failure.message}
      action={failure.searchFirst ? "직접 검색" : "다시 시도"} onPress={failure.searchFirst ? onSearch : retryAll}
      onRetry={failure.searchFirst ? retryAll : undefined} />;
  }
  if (!translationsReady) return <StatusRow message="가사를 번역하고 있어요. 먼저 원문을 읽어 보세요." />;
  if (!notesVisible || sectionNotesStatus === "READY") return null;
  if (sectionNotesStatus === "FAILED") return <StatusRow message="문단 해설을 만들지 못했어요."
    action="문단 해설 다시 시도" onPress={retrySectionNotes} />;
  return <StatusRow message="번역이 준비됐어요. 문단 해설을 만들고 있어요." />;
}

function StatusRow({ message, action, onPress, onRetry }: {
  message: string; action?: string; onPress?: () => void; onRetry?: () => void;
}) {
  return (
    <View style={styles.row}>
      {!action && <ActivityIndicator size="small" color={colors.accent} />}
      <Text accessibilityLiveRegion="polite" style={styles.text}>{message}</Text>
      {onRetry && <Pressable accessibilityRole="button" style={styles.button} onPress={onRetry}>
        <Text style={[styles.action, { color: colors.onSurfaceSubtle }]}>다시 시도</Text>
      </Pressable>}
      {onPress && (
        <Pressable accessibilityRole="button" style={styles.button} onPress={onPress}>
          <Text style={styles.action}>{action}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingVertical: 13, marginHorizontal: 23, flexDirection: "row", alignItems: "center", gap: 10, flexWrap: "wrap" },
  text: { flexGrow: 1, flexBasis: 170, fontFamily: face.regular, letterSpacing: -0.25, color: colors.onBackgroundSubtle, fontSize: 14, lineHeight: 21 },
  button: { minHeight: 48, paddingHorizontal: 4, justifyContent: "center" },
  action: { color: colors.accent, fontSize: 15, fontFamily: face.medium },
});
