import type { Language as ReadingLanguage } from "@lymo/schemas/shared";
import { useState } from "react";
import { ScrollView } from "react-native";

import type { SettingViews } from "@/entities/setting/models/types";
import Sheet from "@/shared/components/Sheet";

import SettingMenu from "../BottomSheetMenu";
import Language from "../LanguageSetting";
import Sync from "../SyncSetting";

interface SettingBottomSheetProps {
  defaultView?: SettingViews;
  trackId?: string;
  language?: ReadingLanguage;
  onSelectLanguage?: (language: ReadingLanguage) => void;
  onReport?: () => void;
  onDismiss: () => void;
}

const titles = { menu: "감상 설정", language: "번역 대상 언어", sync: "곡별 가사 싱크" };

export default function SettingBottomSheet({
  defaultView = "menu", trackId, language, onSelectLanguage, onDismiss, onReport,
}: SettingBottomSheetProps) {
  // The content behind this sheet may finish generating while it is open.
  const [reportVisibleAtOpen] = useState(() => onReport);
  const [view, setView] = useState<SettingViews>(defaultView);
  const current = view === "sync" && !trackId ? "menu" : view;
  const back = current !== defaultView ? () => setView(defaultView) : undefined;
  return <Sheet title={titles[current]} onClose={onDismiss} onBack={back}>
    <ScrollView key={current} contentContainerStyle={{ paddingBottom: 8 }}>
      {current === "menu" && <SettingMenu setView={setView} trackId={trackId} language={language} onReport={reportVisibleAtOpen} />}
      {current === "sync" && <Sync trackId={trackId} />}
      {current === "language" && <Language current={language} onSelect={next => {
        onDismiss();
        onSelectLanguage?.(next);
      }} />}
    </ScrollView>
  </Sheet>;
}
