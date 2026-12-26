import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { TouchableOpacity, View, Image, Text } from "react-native";

import getMetadataString from "@/entities/track/utils/getTrackDetailString";
import { colors } from "@/shared/constants/colors";
import { useSyncStore } from "@/shared/models/syncStore";
import { DeviceMedia as DeviceMediaType } from "@/shared/types/DeviceMedia";

import { styles } from "./styles";

interface DeviceMediaProps {
  deviceMedia: DeviceMediaType;
  onConnect: () => void;
  connectDisabled: boolean;
}

export default function DeviceMedia({ deviceMedia, onConnect, connectDisabled }: DeviceMediaProps) {
  const { isSynced, setIsSynced } = useSyncStore();
  const artwork = deviceMedia.albumArtBase64?.trim();
  const disabled = !isSynced && connectDisabled;
  const connectLabel = isSynced ? "연동 해제하기" : "기기와 연동하기";

  // 연동 해제 버튼 핸들러
  const handleDisconnect = () => {
    setIsSynced(false);
  };

  // 감상 버튼 핸들러
  const handleListen = () => {
    if (!deviceMedia) return;
    router.push({ pathname: "/player", params: { source: "device" } });
  };

  // 미디어가 감지되었을 때
  return (
    <View style={styles.wrapper}>
      <View style={[styles.coverWrapper]}>
        {/* 커버 이미지 */}
        {artwork ? <Image source={{ uri: artwork }} style={styles.cover} /> : null}

        {/* 그라데이션 오버레이 */}
        <LinearGradient
          style={styles.coverGradient}
          colors={["transparent", colors.black]}
          start={[0, 0]}
          end={[0, 0.8]}
        />

        {/* 곡 정보 */}
        <View style={styles.trackMetadata}>
          {/* 정보 */}
          <View style={styles.information}>
            <MaterialIcons name="audiotrack" size={16} style={styles.informationIcon} />
            <Text style={styles.informationText}>기기에서 재생 중인 음악</Text>
          </View>

          <Text style={styles.title} numberOfLines={2}>
            {deviceMedia.title}
          </Text>

          <Text style={styles.details} numberOfLines={3}>
            {getMetadataString({ artist: deviceMedia.artist, album: deviceMedia.album })}
          </Text>
        </View>
      </View>

      <View style={styles.footer}>
        {/* 연동 및 연동 해제 버튼 */}
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={connectLabel}
          accessibilityState={{ disabled, busy: disabled }}
          disabled={disabled}
          style={[styles.button, disabled && styles.disabledButton]}
          onPress={isSynced ? handleDisconnect : onConnect}
        >
          <MaterialIcons name={isSynced ? "close" : "sync"} size={20} style={styles.buttonIcon} />
          <Text style={styles.buttonText}>{disabled ? "설정 확인 중" : connectLabel}</Text>
        </TouchableOpacity>

        {/* 감상 버튼 */}
        {isSynced && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="감상하기" style={styles.button} onPress={handleListen}>
            <MaterialIcons name="music-note" size={20} style={styles.buttonIcon} />
            <Text style={styles.buttonText}>감상하기</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}
