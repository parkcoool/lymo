import { BottomSheetBackdrop, BottomSheetModal, BottomSheetScrollView } from "@gorhom/bottom-sheet";
import type { Language as ReadingLanguage } from "@lymo/schemas/shared";
import React, { useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { SettingViews } from "@/entities/setting/models/types";

import SettingMenu from "../BottomSheetMenu";
import Language from "../LanguageSetting";
import Sync from "../SyncSetting";

import { styles } from "./styles";

interface SettingBottomSheetProps {
  ref?: React.Ref<BottomSheetModal>;
  defaultView?: SettingViews;
  trackId?: string;
  language?: ReadingLanguage;
  onSelectLanguage?: (language: ReadingLanguage) => void;
  onDismiss?: () => void;
}

export default function SettingBottomSheet({ ref, defaultView = "menu", trackId, language, onSelectLanguage, onDismiss }: SettingBottomSheetProps) {
  const { bottom } = useSafeAreaInsets();
  const [view, setView] = useState<SettingViews>(defaultView);

  const handleDismiss = () => {
    setView(defaultView);
    onDismiss?.();
  };

  // 렌더링할 내용 결정
  const renderContent = () => {
    switch (view) {
      case "menu":
        return <SettingMenu setView={setView} trackId={trackId} language={language} />;
      case "sync":
        return <Sync trackId={trackId} />;
      case "language":
        return <Language current={language} onSelect={onSelectLanguage} />;
      default:
        return null;
    }
  };

  return (
    <BottomSheetModal
      ref={ref}
      onDismiss={handleDismiss}
      backdropComponent={(props) => (
        <BottomSheetBackdrop
          {...props}
          pressBehavior="close"
          appearsOnIndex={0}
          disappearsOnIndex={-1}
        />
      )}
      backgroundStyle={styles.modalBackground}
      handleIndicatorStyle={styles.modalHandleIndicator}
      style={styles.wrapper}
      bottomInset={bottom + 4}
      detached
      activeOffsetY={[-20, 20]}
      failOffsetX={[-20, 20]}
    >
      <BottomSheetScrollView contentContainerStyle={styles.content}>{renderContent()}</BottomSheetScrollView>
    </BottomSheetModal>
  );
}
