import type { ReportStoryInput, ReportStoryOutput } from "@lymo/schemas/functions";
import { useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { userMutation } from "@/core/functions";
import { useUserStore } from "@/entities/auth/model/userStore";
import Artwork from "@/shared/components/Artwork";
import Glyph from "@/shared/components/Glyph";
import Sheet from "@/shared/components/Sheet";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

type Reason = ReportStoryInput["reason"];
const reasons: Record<Reason, string> = {
  unsafe: "불쾌하거나 위험한 내용이에요",
  translation: "번역이 틀리거나 어색해요",
  context: "해설이 가사와 맞지 않아요",
  source: "사실이나 출처가 잘못됐어요",
  version: "다른 곡의 가사예요",
};
const send = userMutation<ReportStoryInput, ReportStoryOutput>("reportStory");

export type ReportTarget = {
  title: string;
  artwork: string;
  back?: number | "settings";
  input: Omit<ReportStoryInput, "reason">;
};

export default function ReportStory({ target, onClose, onBack }: {
  target: ReportTarget; onClose: () => void; onBack?: () => void;
}) {
  const { user } = useUserStore();
  const submitting = useRef(false);
  const [selected, select] = useState<Reason>();
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const { title, artwork, input } = target;
  const scope = input.stage === "opening" ? "첫 한 줄 요약" :
    input.line === undefined ? (input.stage === "preview" ? "생성 중인 해석" : "곡 전체") : (input.line + 1) + "번째 줄";
  const submit = async () => {
    if (submitting.current || !user || !selected || done) return;
    submitting.current = true;
    setError("");
    setSending(true);
    try {
      await send({ uid: user.uid, input: { ...input, reason: selected } });
      setDone(true);
    } catch (cause) {
      const code = (cause as { code?: string } | null)?.code?.split("/").at(-1);
      setError(code === "resource-exhausted" ? "신고가 많아요. 잠시 후 다시 시도해 주세요." :
        code === "not-found" ? "해석을 확인하지 못했어요. 곡을 다시 열어 주세요." :
          "신고를 보내지 못했어요. 인터넷 연결을 확인해 주세요.");
    } finally {
      submitting.current = false;
      setSending(false);
    }
  };
  return <Sheet title="AI 해석 신고" onClose={onClose} onBack={done || sending ? undefined : onBack}>
    <ScrollView key={done ? "sent" : "form"} contentContainerStyle={styles.body}>
      {done ? <View style={styles.result}>
        <View style={styles.tick}><Glyph name="check" size={28} weight={2.5} color={colors.accent} /></View>
        <Text accessibilityLiveRegion="polite" style={styles.heading}>신고를 접수했어요</Text>
        <Text style={styles.caption}>해석을 검토하는 데 사용할게요.</Text>
      </View> : <>
        <View style={styles.track}>
          <Artwork title={title} uri={artwork} size={48} radius={6} />
          <View style={styles.metadata}>
            <Text numberOfLines={2} style={styles.title}>{title}</Text>
            <Text style={styles.caption}>{scope}  ·  {input.language === "ko" ? "한국어" : "영어"} 해석</Text>
          </View>
        </View>
        <View accessibilityRole="radiogroup" accessibilityLabel="신고 사유" style={styles.options}>
          {(Object.keys(reasons) as Reason[]).map(reason => {
            const checked = selected === reason;
            return <Pressable accessibilityRole="radio" accessibilityState={{ checked, disabled: sending }}
              key={reason} disabled={sending} onPress={() => { select(reason); setError(""); }}
              style={({ pressed }) => [styles.choice, pressed && styles.pressed]}>
              <View style={[styles.radio, checked && styles.checked]}>
                {checked && <View style={styles.fill} />}
              </View>
              <Text style={[styles.label, checked && styles.selected]}>{reasons[reason]}</Text>
            </Pressable>;
          })}
        </View>
        <Text style={styles.caption} textBreakStrategy="balanced">
          {input.stage === "opening" ? "신고한 AI 요약과 곡·해석 정보, 사유를 30일간 보관해요." :
            "신고한 곡과 해석의 식별 정보, 위치와 사유를 30일간 보관해요."}
          {" "}신고 기록에 가사 원문과 사용자 ID는 남기지 않아요.
        </Text>
        {!!error && <Text accessibilityLiveRegion="assertive" style={styles.error}>{error}</Text>}
      </>}
      <Pressable accessibilityRole="button" disabled={!done && (!selected || !user || sending)}
        accessibilityLabel={done ? "확인" : "신고 보내기"} accessibilityState={{ busy: sending, disabled: !done && (!selected || !user || sending) }}
        onPress={done ? onClose : submit}
        style={({ pressed }) => [styles.submit, !done && (!selected || !user) && styles.disabled, pressed && styles.pressed]}>
        {sending ? <ActivityIndicator color={colors.accentInk} /> :
          <Text style={[styles.submitLabel, !done && (!selected || !user) && styles.muted]}>{done ? "확인" : "신고 보내기"}</Text>}
      </Pressable>
    </ScrollView>
  </Sheet>;
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 23, paddingBottom: 8 },
  track: { flexDirection: "row", alignItems: "center", gap: 14, marginTop: 6, marginBottom: 16 },
  metadata: { flex: 1, gap: 3 },
  title: { fontFamily: face.bold, fontSize: 17, color: colors.onSurface, letterSpacing: -0.45 },
  caption: { color: colors.onBackgroundSubtle, fontFamily: face.regular, fontSize: 14, lineHeight: 21, letterSpacing: -0.3 },
  options: { borderTopWidth: 0.65, borderTopColor: "#FFFFFF20", paddingVertical: 7, marginBottom: 8 },
  choice: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 50, paddingVertical: 9 },
  radio: { width: 20, height: 20, borderRadius: 10, borderColor: colors.onBackgroundSubtle, borderWidth: 1.7,
    alignItems: "center", justifyContent: "center" },
  checked: { borderColor: colors.accent },
  fill: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent },
  label: { color: colors.onSurface, fontFamily: face.medium, fontSize: 16, letterSpacing: -0.35, flexShrink: 1 },
  selected: { color: colors.accent },
  error: { color: colors.danger, fontFamily: face.regular, fontSize: 14, marginTop: 12 },
  submit: { minHeight: 51, borderRadius: 28, backgroundColor: colors.accent, marginTop: 22, paddingVertical: 10,
    alignItems: "center", justifyContent: "center" },
  disabled: { backgroundColor: colors.elevated },
  submitLabel: { fontSize: 16, fontFamily: face.bold, color: colors.accentInk, letterSpacing: -0.35 },
  muted: { color: colors.onBackgroundSubtle },
  pressed: { opacity: 0.6 },
  result: { alignItems: "center", gap: 7, paddingVertical: 20 },
  tick: { width: 60, height: 60, backgroundColor: colors.primaryBackground, borderRadius: 30,
    alignItems: "center", justifyContent: "center", marginBottom: 9 },
  heading: { fontSize: 22, fontFamily: face.bold, color: colors.white, letterSpacing: -0.6 },
});
