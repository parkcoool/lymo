import { useSyncExternalStore } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

import Glyph, { type IconName } from "./Glyph";
import Sheet from "./Sheet";

interface PromptAction {
  title: string;
  message?: string;
  icon?: IconName;
  tone?: "remove" | "connect";
  confirm?: string;
  cancel?: string;
  onConfirm?: () => void;
}

const listeners = new Set<() => void>();
const queue: (PromptAction & { id: number })[] = [];
let sequence = 0;
function current() { return queue[0]; }
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function showPrompt(request: PromptAction) {
  if (queue.some(item => item.title === request.title && item.message === request.message)) return;
  queue.push({ ...request, id: ++sequence });
  listeners.forEach(listener => listener());
}

export function showMessage(title: string, message?: string) {
  showPrompt({ title, message });
}

export default function PromptHost() {
  const request = useSyncExternalStore(subscribe, current);
  if (!request) return null;
  const remove = request.tone === "remove";
  const finish = (accepted = false) => {
    // A double tap cannot confirm the next action in the queue.
    if (queue[0] !== request) return;
    queue.shift();
    listeners.forEach(listener => listener());
    if (accepted) request.onConfirm?.();
  };
  return <Sheet key={request.id} onClose={() => finish()} title={request.title}>
    <ScrollView contentContainerStyle={styles.body}>
      {request.message && <Text textBreakStrategy="balanced" style={styles.message}>{request.message}</Text>}
      {request.tone === "connect" && <View style={styles.tip}>
        <Glyph name="shield" size={22} color={colors.accent} />
        <Text textBreakStrategy="balanced" style={styles.copy}>{"개인 알림은 읽지 않아요.\n권한 없이도 직접 검색할 수 있어요."}</Text>
      </View>}
      <Pressable accessibilityRole="button" onPress={() => finish(true)}
        style={({ pressed }) => [styles.confirm, remove && styles.remove, pressed && styles.pressed]}>
        {request.icon && <Glyph name={request.icon} color={remove ? colors.danger : colors.accentInk} size={20} />}
        <Text style={[styles.action, remove && styles.danger]}>{request.confirm ?? "확인"}</Text>
      </Pressable>
      {request.onConfirm && <Pressable accessibilityRole="button" onPress={() => finish()}
        style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}>
        <Text style={styles.cancelText}>{request.cancel ?? "취소"}</Text>
      </Pressable>}
    </ScrollView>
  </Sheet>;
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 22, paddingBottom: 4 },
  message: { fontSize: 16, lineHeight: 25, fontFamily: face.regular, color: "#DDDADD", letterSpacing: -0.35 },
  tip: { marginTop: 19, gap: 12, borderRadius: 15, padding: 15, backgroundColor: colors.elevated,
    flexDirection: "row", alignItems: "center" },
  copy: { flex: 1, fontSize: 14, lineHeight: 21, letterSpacing: -0.3, fontFamily: face.regular, color: colors.onSurface },
  confirm: { flexDirection: "row", gap: 9, marginTop: 25, minHeight: 53, paddingVertical: 12, paddingHorizontal: 16,
    alignItems: "center", justifyContent: "center", borderRadius: 28, backgroundColor: colors.accent },
  cancel: { marginTop: 4, alignItems: "center", minHeight: 49, justifyContent: "center", paddingVertical: 9 },
  action: { fontFamily: face.bold, fontSize: 16, color: colors.accentInk, letterSpacing: -0.4, flexShrink: 1, textAlign: "center" },
  cancelText: { fontFamily: face.medium, fontSize: 15, color: colors.onSurfaceSubtle, letterSpacing: -0.4 },
  remove: { backgroundColor: "#47292E" },
  danger: { color: "#FFABB0" },
  pressed: { opacity: 0.62 },
});
