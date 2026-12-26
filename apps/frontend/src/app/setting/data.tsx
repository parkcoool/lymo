import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { clipLimit, visitLimit } from "@/entities/library/shelf";
import { useShelf } from "@/entities/library/ShelfProvider";
import PrivacyTipItem from "@/features/setting/components/SettingMenuPage/PrivacyTipItem";
import Glyph, { type IconName } from "@/shared/components/Glyph";
import { colors } from "@/shared/constants/colors";
import { face } from "@/shared/constants/type";

const topics: [IconName, string, string][] = [
  ["stats", "내 감상 통계", "켜면 최근 7일간 사용 횟수와 대기 시간을 이 기기에 기록해요. 통계에는 곡명과 검색어를 남기지 않아요. 설정에서 끄면 통계도 지워져요."],
  ["shield", "로그인과 좋아요", "이름이나 이메일을 입력할 필요 없이 Firebase로 익명 로그인해요. 서버는 이 계정으로 좋아요와 반응을 구분해요. 앱을 다시 설치하면 이전 계정으로 돌아가기 어려워요."],
  ["headphones", "음악 연결과 알림", "연동하면 곡명과 가수, 곡 길이를 서버에 보내요. 인사이트 알림을 켜면 앱을 닫아도 곡 정보를 확인해요. 음악을 찾을 때 Spotify와 LRCLIB을 이용할 수 있어요."],
  ["search", "직접 검색", "검색을 실행하면 검색어를 Lymo 서버에 보내요. ‘Lymo에 등록된 곡만’을 켜면 검색어를 LRCLIB에 보내지 않아요."],
  ["spark", "AI 해석", "Lymo가 곡 정보와 가사를 Google의 AI로 해석해요. 해석의 배경을 확인할 때 웹 검색을 쓸 수 있어요. 서버에 저장된 곡과 해석은 다른 사람도 열 수 있어요."],
  ["flag", "해석 신고", "해석을 신고하면 곡과 해석 번호, 위치, 사유를 30일간 보관해요. 첫 요약을 신고하면 해당 요약도 함께 남겨요. 신고 기록에는 사용자 ID와 가사 원문을 저장하지 않아요."],
];

export default function DataPage() {
  const { ready, shelf } = useShelf();
  const lines = shelf.clips.filter(c => c.kind === "line").length;
  return <SafeAreaView edges={["left", "right", "bottom"]} style={styles.page}>
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <LinearGradient style={styles.local} colors={["#27232C", "#4C2E31"]} start={[0, 0.5]} end={[1, 0.9]}>
        <View style={styles.row}>
          <Glyph name="bookmark" color={colors.accent} size={19} />
          <Text accessibilityRole="header" style={styles.heading}>이 기기에만 저장해요</Text>
        </View>
        {ready && <View style={styles.counts}>
          {[["최근 감상", shelf.remember ? shelf.visits.length : "꺼짐"], ["가사", lines],
            ["표현", shelf.clips.length - lines]].map(([name, count]) =>
            <View key={name} style={styles.metric} accessible>
              <Text style={styles.name}>{name}</Text>
              <Text style={styles.value}>{count}</Text>
            </View>)}
        </View>}
        <Text style={[styles.body, styles.intro]}>최근 감상은 {visitLimit}곡까지, 가사와 표현은 합쳐서 {clipLimit}개까지 남아요. 앱을 삭제하면 함께 지워져요.</Text>
        <Pressable accessibilityRole="button" style={({ pressed }) => [styles.link, pressed && { opacity: 0.6 }]}
          onPress={() => router.dismissTo("/library")}>
          <Text style={styles.action}>보관함에서 관리하기</Text>
          <Glyph name="arrow" color={colors.accent} size={18} />
        </Pressable>
      </LinearGradient>
      {topics.map(([icon, title, copy]) => <View key={title} style={styles.topic}>
        <View style={styles.row}>
          <Glyph name={icon} size={20} color={colors.accent} />
          <Text style={styles.heading} accessibilityRole="header">{title}</Text>
        </View>
        <Text textBreakStrategy="balanced" style={styles.body}>{copy}</Text>
      </View>)}
      <PrivacyTipItem />
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.background },
  content: { width: "100%", maxWidth: 720, alignSelf: "center", paddingHorizontal: 22, paddingTop: 12, paddingBottom: 32 },
  local: { borderRadius: 20, paddingHorizontal: 19, paddingTop: 20, paddingBottom: 7, gap: 10, marginBottom: 5 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  counts: { flexDirection: "row", marginVertical: 9, gap: 10, flexWrap: "wrap" },
  metric: { flex: 1, minWidth: 54, gap: 4 },
  value: { color: colors.onBackground, fontSize: 24, fontFamily: face.bold, letterSpacing: -0.6 },
  name: { color: "#D7C8C8", fontFamily: face.medium, fontSize: 14, letterSpacing: -0.35 },
  link: { minHeight: 48, flexDirection: "row", gap: 10, alignItems: "center" },
  action: { flexShrink: 1, fontFamily: face.medium, fontSize: 15, color: colors.accent, letterSpacing: -0.35 },
  topic: { gap: 10, paddingVertical: 21, borderBottomWidth: 0.65, borderBottomColor: colors.divider },
  heading: { color: colors.onBackground, fontSize: 17, fontFamily: face.bold, letterSpacing: -0.45, flexShrink: 1 },
  body: { color: colors.onSurfaceSubtle, fontSize: 15, fontFamily: face.regular, letterSpacing: -0.33, lineHeight: 23 },
  intro: { color: "#E7D9DB", fontSize: 14, lineHeight: 22 },
});
