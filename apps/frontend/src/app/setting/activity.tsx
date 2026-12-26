import { LinearGradient } from "expo-linear-gradient";
import { useState } from "react";
import { ImageBackground, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useLocalActivity } from "@/entities/activity/activityStore";
import { calendarDay, summarize } from "@/entities/activity/week";
import { SettingToggleItem } from "@/entities/setting/ui/SettingItem";
import { moonArt } from "@/shared/components/Artwork";
import Glyph from "@/shared/components/Glyph";
import Notice from "@/shared/components/Notice";
import { showPrompt } from "@/shared/components/Prompt";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

const weekdays = ["일", "월", "화", "수", "목", "금", "토"];
const seconds = (ms: number, n: number) => !n ? "기록 없음" : ms / n < 100 ? "0.1초 미만" : (ms / n / 1000).toFixed(1) + "초";
const count = (n: number) => n.toLocaleString() + "회";
const ratio = (n: number, total: number) => total ? n + " / " + total + "회" : "기록 없음";

function Row({ name, value }: { name: string; value: string }) {
  return <View style={styles.row} accessible>
    <Text style={styles.label}>{name}</Text>
    <Text style={styles.value}>{value}</Text>
  </View>;
}

export default function Activity() {
  const week = useLocalActivity();
  const [detail, setDetail] = useState(false);
  const { sum, activeDays, days } = summarize(week, calendarDay());
  const high = Math.max(1, ...days.map(d => d.reads));
  const disable = () => showPrompt({
    title: "통계를 끌까요?", message: "이 기기에 저장된 통계를 모두 지워요. 보관함과 최근 감상 기록은 그대로 남아요.",
    tone: "remove", confirm: "끄고 삭제", onConfirm: week.clear,
  });
  return <SafeAreaView style={styles.page} edges={["left", "right", "bottom"]}>
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {!week.enabled ? <ImageBackground style={styles.feature} source={moonArt}>
        <LinearGradient colors={["#120F1600", "#151017EB"]} style={StyleSheet.absoluteFill} />
        <Text style={styles.claim}>일주일 동안{"\n"}얼마나 읽었을까요?</Text>
        <Text style={styles.sub}>해석을 연 횟수와 모은 표현을 한눈에 보세요.</Text>
      </ImageBackground> : <View style={styles.chart}>
        <LinearGradient colors={["#462836", "#201C27"]} start={[1, 0]} end={[0, 0.55]} style={StyleSheet.absoluteFill} />
        <Text style={styles.period}>최근 7일 · {activeDays}일 방문</Text>
        <Text style={styles.claim}>해석 {sum.reads.toLocaleString()}번</Text>
        <View style={styles.days}>
          {days.map(({ day, reads }, i) => {
            const label = i === 6 ? "오늘" : weekdays[new Date(day * 86_400_000).getUTCDay()];
            return <View key={day} style={styles.column} accessible accessibilityLabel={label + " " + reads + "회"}>
              <View style={[styles.bar, { height: !reads ? 4 : 9 + Math.round(reads / high * 65),
                backgroundColor: !reads ? "#514858" : i === 6 ? colors.accent : colors.lavender }]} />
              <Text style={[styles.day, i === 6 && styles.today]}>{label}</Text>
            </View>;
          })}
        </View>
      </View>}

      <SettingToggleItem title="이 기기에 통계 저장" value={week.enabled} disabled={!week.loaded}
        icon={<Glyph name="stats" size={20} color={colors.accent} />}
        onValueChange={enabled => enabled ? week.change(true) : disable()} />
      <Text style={styles.note}>켠 뒤부터 최근 7일의 날짜별 횟수와 대기 시간만 기기에 기록해요. 곡명, 검색어, 가사는 통계에 남기지 않아요. 끄면 통계가 사라져요.</Text>
      {week.failed && <>
        <Notice title={week.loaded ? "통계 변경을 저장하지 못했어요" : "통계를 읽지 못했어요"} onPress={week.retry} />
        {!week.loaded && <Pressable style={styles.delete} accessibilityRole="button" onPress={disable}>
          <Text style={styles.note}>기존 통계 지우기</Text>
        </Pressable>}
      </>}
      {week.enabled && <>
        <Text style={styles.title} accessibilityRole="header">이번에 모은 것</Text>
        <Row name="좋아요 누르기" value={count(sum.likes)} />
        <Row name="가사 한 줄 저장" value={count(sum.lines)} />
        <Row name="표현 저장" value={count(sum.words)} />
        <Text style={styles.note}>나중에 취소한 횟수도 포함해요.</Text>
        <Pressable style={styles.section} accessibilityRole="button" accessibilityState={{ expanded: detail }}
          onPress={() => setDetail(!detail)}>
          <Text style={styles.head}>연결과 해석 속도</Text>
          <View style={detail && styles.up}><Glyph name="down" size={20} color={colors.onBackgroundSubtle} /></View>
        </Pressable>
        {detail && <>
          <Row name="무음 예시 열기" value={count(sum.examples)} />
          <Row name="기기 연동 선택" value={count(sum.connections)} />
          <Row name="기기 곡 인식 성공" value={ratio(sum.identified, sum.identified + sum.unknown + sum.lookupErrors)} />
          <Row name="검색 결과 있음" value={ratio(sum.matches, sum.searches)} />
          <Row name="검색 결과 없음" value={count(sum.misses)} />
          <Row name="검색 오류" value={count(sum.outages)} />
          <Row name="해석을 끝까지 불러옴" value={count(sum.finished)} />
          <Row name="해석 준비 전 닫음" value={count(sum.early)} />
          <Row name="기존 해석 준비" value={seconds(sum.loadingMs, sum.preparations)} />
          <Row name="생성 중 첫 해석 준비" value={seconds(sum.generatedMs, sum.generation)} />
          <Text style={styles.note}>해석 화면에서 처음 읽을 내용이 준비될 때까지 걸린 평균 시간이에요. 다른 앱에 머문 시간과 무음 예시는 빼요.</Text>
        </>}
      </>}
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: 22, paddingBottom: 38, paddingTop: 12, width: "100%", maxWidth: 660, alignSelf: "center" },
  feature: { minHeight: 260, borderRadius: 21, overflow: "hidden", padding: 22, justifyContent: "flex-end", gap: 7, marginBottom: 12 },
  chart: { minHeight: 240, borderRadius: 21, overflow: "hidden", padding: 21, gap: 6, marginBottom: 12 },
  claim: { color: colors.white, fontSize: 26, lineHeight: 33, fontFamily: face.bold, letterSpacing: -1.1 },
  sub: { color: colors.onSurface, fontSize: 15, lineHeight: 21, fontFamily: face.regular, letterSpacing: -0.4 },
  period: { fontSize: 14, color: colors.onSurfaceSubtle, fontFamily: face.medium, letterSpacing: -0.35 },
  days: { flexDirection: "row", alignItems: "flex-end", minHeight: 118, marginTop: 7 },
  column: { flex: 1, alignItems: "center", gap: 11 },
  bar: { width: "52%", borderRadius: 12, maxWidth: 34 },
  day: { fontFamily: face.medium, fontSize: 13, color: colors.onSurfaceSubtle },
  today: { color: colors.accent },
  note: { fontFamily: face.regular, fontSize: 14, lineHeight: 21, color: colors.onBackgroundSubtle,
    marginTop: 5, letterSpacing: -0.25 },
  title: { fontSize: 19, fontFamily: face.bold, color: colors.white, marginTop: 30, marginBottom: 9, letterSpacing: -0.62 },
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, minHeight: 42, paddingVertical: 7 },
  label: { flexGrow: 1, color: colors.onSurface, fontSize: 15.5, fontFamily: face.regular, letterSpacing: -0.35 },
  value: { color: colors.onSurfaceSubtle, fontFamily: face.medium, fontVariant: ["tabular-nums"], fontSize: 15 },
  section: { flexDirection: "row", alignItems: "center", minHeight: 63, marginTop: 22, borderTopWidth: 1, borderColor: colors.divider },
  head: { flex: 1, color: colors.white, fontSize: 17, fontFamily: face.medium, letterSpacing: -0.5 },
  up: { transform: [{ rotate: "180deg" }] },
  delete: { minHeight: 46, alignItems: "center", justifyContent: "center" },
});
