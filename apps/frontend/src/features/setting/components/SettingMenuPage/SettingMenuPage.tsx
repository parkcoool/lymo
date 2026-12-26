import ExpoConstants from "expo-constants";
import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import ShelfIssue from "@/entities/library/ShelfIssue";
import { useShelf } from "@/entities/library/ShelfProvider";
import { useSettingStore } from "@/entities/setting/models/settingStore";
import ReadingOptions from "@/entities/setting/ui/ReadingOptions";
import { SettingItem, SettingToggleItem } from "@/entities/setting/ui/SettingItem";
import { modes, sizes } from "@/entities/setting/utils/reading";
import Glyph from "@/shared/components/Glyph";
import Notice from "@/shared/components/Notice";
import { showPrompt } from "@/shared/components/Prompt";

import SettingsStatus from "../SettingsStatus";

import PrivacyTipItem from "./PrivacyTipItem";
import { styles } from "./styles";
import Sync from "./Sync";
import TranslateLanguage from "./TranslateLanguage";

export default function SettingMenuPage() {
  const { ready, loadError, retryLoad, setting } = useSettingStore();
  const { shelf, dispatch, ready: shelfReady, savingFailed, error, retry } = useShelf();
  const [reading, setReading] = useState(false);
  const history = (enabled: boolean) => {
    if (enabled || !shelf.visits.length) {
      dispatch({ type: "history", enabled });
      return;
    }
    showPrompt({
      title: "최근 기록을 끌까요?", message: "최근에 본 곡과 읽던 위치가 지워져요. 좋아요와 저장한 가사, 표현은 그대로 남아요.",
      tone: "remove", confirm: "끄고 삭제", onConfirm: () => dispatch({ type: "history", enabled: false }),
    });
  };
  return (
    <SafeAreaView style={styles.container} edges={["left", "right", "bottom"]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
        {!ready ? <SettingsStatus retry={loadError ? retryLoad : undefined} /> : (
          <>
            <Text style={styles.group} accessibilityRole="header">해석과 가사</Text>
            <View style={styles.itemContainer}>
              <TranslateLanguage />
              <SettingItem icon={<Glyph name="text" size={22} />}
                title="읽기 설정" description={modes[setting.readingMode] + " 모드 · " + sizes[setting.textSize]}
                onPress={() => setReading(true)} />
            </View>
            <Text style={styles.group} accessibilityRole="header">음악 연결</Text>
            <View style={styles.itemContainer}>
              <Sync />
            </View>
            <Text style={styles.group} accessibilityRole="header">기록과 개인정보</Text>
            <View style={styles.itemContainer}>
              <SettingToggleItem title="최근 감상 기록" description="이 기기에서 읽던 위치 기억하기"
                icon={<Glyph name="clock" size={22} />}
                value={shelfReady && shelf.remember} disabled={!shelfReady} onValueChange={history} />
              {error ? <ShelfIssue /> : savingFailed && <Notice title="기록 설정을 저장하지 못했어요" onPress={retry} />}
              <SettingItem title="내 감상 통계" icon={<Glyph name="stats" size={21} />}
                onPress={() => router.push("/setting/activity")} />
              <SettingItem title="데이터 사용 안내" icon={<Glyph name="details" size={21} />}
                onPress={() => router.push("/setting/data")} />
              <PrivacyTipItem />
            </View>
            <Text style={styles.footnote} textBreakStrategy="balanced">최근 기록, 가사, 표현은 이 기기에만 저장해요.{"\n"}앱을 삭제하면 함께 지워져요.</Text>
            <Text style={styles.group} accessibilityRole="header">Lymo</Text>
            <View style={styles.itemContainer}>
              <SettingItem title="무음 예시 다시 보기" icon={<Glyph name="record" size={22} />}
                onPress={() => router.push("/sample")} />
              <SettingItem title="글꼴 라이선스" icon={<Glyph name="book" size={22} />}
                onPress={() => router.push("/setting/fonts")} />
            </View>
            <Text style={styles.version}>Lymo {ExpoConstants.expoConfig?.version}</Text>
          </>
        )}
      </ScrollView>
      {reading && <ReadingOptions onClose={() => setReading(false)} />}
    </SafeAreaView>
  );
}
