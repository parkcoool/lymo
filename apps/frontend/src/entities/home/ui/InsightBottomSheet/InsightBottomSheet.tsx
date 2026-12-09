import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { BottomSheetBackdrop, BottomSheetModal, BottomSheetView } from "@gorhom/bottom-sheet";
import { useRef, type RefObject } from "react";
import { TouchableOpacity, View, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import InsightAnimation from "../InsightAnimation";

import { styles } from "./styles";

interface InsightBottomSheetProps {
  modalRef: RefObject<BottomSheetModal | null>;
  onChoice: (enableAlerts: boolean) => void;
}

export default function InsightBottomSheet({ modalRef, onChoice }: InsightBottomSheetProps) {
  const { bottom } = useSafeAreaInsets();
  const choice = useRef<boolean | undefined>(undefined);

  const handleChoose = (enableAlerts: boolean) => {
    if (choice.current !== undefined) return;
    choice.current = enableAlerts;
    modalRef.current?.dismiss();
  };

  const handleDismiss = () => {
    const enableAlerts = choice.current ?? false;
    choice.current = undefined;
    onChoice(enableAlerts);
  };

  return (
    <BottomSheetModal
      ref={modalRef}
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
      onDismiss={handleDismiss}
    >
      <BottomSheetView style={styles.content}>
        <View style={styles.top}>
          <Text style={styles.title}>음악 인사이트 알림도 받아볼까요?</Text>
          <Text style={styles.description}>
            알림을 켜면 앱이 백그라운드에 있을 때도 곡 제목, 가수, 재생 길이를 서버로 보내
            인사이트를 찾아요. 알림은 설정에서 바꿀 수 있어요.
          </Text>
        </View>

        <InsightAnimation />

        <View style={styles.footer}>
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.button}
            onPress={() => handleChoose(true)}
          >
            <MaterialIcons name="notifications" size={20} style={styles.buttonIcon} />
            <Text style={styles.buttonText}>알림 켜고 연동</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            style={[styles.button, styles.secondaryButton]}
            onPress={() => handleChoose(false)}
          >
            <Text style={styles.buttonText}>알림 없이 연동</Text>
          </TouchableOpacity>
        </View>
      </BottomSheetView>
    </BottomSheetModal>
  );
}
