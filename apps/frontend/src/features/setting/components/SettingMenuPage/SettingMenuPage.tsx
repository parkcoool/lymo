import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import ExpoConstants from "expo-constants";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useShelf } from "@/entities/library/ShelfProvider";
import { useSettingStore } from "@/entities/setting/models/settingStore";
import ReadingOptions from "@/entities/setting/ui/ReadingOptions";
import { SettingItem, SettingToggleItem } from "@/entities/setting/ui/SettingItem";
import { modes, sizes } from "@/entities/setting/utils/reading";
import Notice from "@/shared/components/Notice";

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
    Alert.alert("최근 기록을 끌까요?", "이 기기에서 최근에 본 곡과 읽던 위치가 지워져요. 좋아요와 저장한 가사, 표현은 그대로 남아요.", [
      { text: "취소", style: "cancel" },
      { text: "끄고 삭제", style: "destructive", onPress: () => dispatch({ type: "history", enabled: false }) },
    ]);
  };
  return (
    <SafeAreaView style={styles.container} edges={["left", "right", "bottom"]}>
      <ScrollView contentContainerStyle={styles.content}>
        {!ready ? <SettingsStatus retry={loadError ? retryLoad : undefined} /> : (
          <>
            <Text style={styles.group} accessibilityRole="header">해석과 가사</Text>
            <View style={styles.itemContainer}>
              <TranslateLanguage />
              <SettingItem icon={<MaterialIcons name="text-fields" size={24} style={styles.icon} />}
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
                icon={<MaterialIcons name="history" size={24} style={styles.icon} />}
                value={shelfReady && shelf.remember} disabled={!shelfReady} onValueChange={history} />
              {(error || savingFailed) && <Notice title="기록 설정을 저장하거나 읽지 못했어요" onPress={retry} />}
              <PrivacyTipItem />
            </View>
            <Text style={styles.footnote}>최근 기록과 저장한 가사, 표현은 이 기기에 보관해요. 앱을 삭제하면 사라져요.
              {"\n"}곡별 하이라이트 시간은 해당 곡의 설정에서 바꿀 수 있어요.</Text>
            <View style={styles.itemContainer}>
              <SettingItem title="무음 예시 다시 보기" icon={<MaterialIcons name="auto-stories" size={23} style={styles.icon} />}
                onPress={() => router.push("/sample")} />
            </View>
            <Text style={styles.version}>Lymo {ExpoConstants.expoConfig?.version}</Text>
          </>
        )}
      </ScrollView>
      {reading && <ReadingOptions onClose={() => setReading(false)} />}
    </SafeAreaView>
  );
}
