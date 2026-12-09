import { LinearGradient } from "expo-linear-gradient";
import { View, Image, Text } from "react-native";

import getMetadataString from "@/entities/track/utils/getTrackDetailString";
import Skeleton from "@/shared/components/Skeleton";
import useWindowSize from "@/shared/hooks/useWindowSize";

import { styles } from "./styles";

interface IntroProps {
  title?: string;
  artists?: string[];
  album?: string | null;
  albumArt?: string;
  coverColor?: string;
  publishedAt?: string | null;
}

export default function Intro({ coverColor, ...track }: IntroProps) {
  const { width: windowWidth } = useWindowSize();
  const artwork = track.albumArt?.trim();

  // 곡 메타데이터 문자열 생성
  const metadataString = getMetadataString({
    artist: track.artists,
    album: track.album,
    publishedAt: track.publishedAt,
  });

  return (
    <View style={[styles.wrapper, { width: windowWidth, height: windowWidth }]}>
      {/* 커버 이미지 */}
      {artwork ? (
        <Image
          source={{ uri: artwork }}
          style={styles.cover}
          width={windowWidth}
          height={windowWidth}
          resizeMode="cover"
        />
      ) : null}

      {/* 그라데이션 오버레이 */}
      <LinearGradient
        style={styles.coverGradient}
        colors={["transparent", coverColor ?? "#000000"]}
      />
      <LinearGradient style={styles.coverGradient} colors={["transparent", "#000000CC"]} />

      {/* 곡 정보 */}
      <View style={styles.infoContainer}>
        {track.title ? (
          <Text style={styles.title} numberOfLines={3}>
            {track.title}
          </Text>
        ) : (
          <Skeleton height={24} width="50%" />
        )}

        {metadataString.length > 0 ? (
          <Text style={styles.metadata} numberOfLines={3}>
            {metadataString}
          </Text>
        ) : (
          <Skeleton opacity={0.5} />
        )}
      </View>
    </View>
  );
}
