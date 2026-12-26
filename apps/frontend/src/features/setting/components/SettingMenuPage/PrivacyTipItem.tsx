import * as Linking from "expo-linking";

import { SettingItem } from "@/entities/setting/ui/SettingItem";
import Glyph from "@/shared/components/Glyph";
import { showMessage } from "@/shared/components/Prompt";

export default function PrivacyTipItem() {
  const handlePress = () => {
    void Linking.openURL(
      "https://jagged-stone-714.notion.site/Lymo-2c40a4483ff6801aad04ecaad94214a3?source=copy_link"
    ).catch(() => showMessage("개인정보처리방침을 열지 못했어요.", "연결을 확인한 뒤 다시 시도해 주세요."));
  };

  return (
    <SettingItem
      icon={<Glyph name="shield" size={22} />}
      title="개인정보처리방침"
      onPress={handlePress}
    />
  );
}
