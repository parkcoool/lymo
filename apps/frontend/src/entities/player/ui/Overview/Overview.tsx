import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import type { GroundedFact } from "@lymo/schemas/doc";
import { useState } from "react";
import { View, Text, TouchableOpacity } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";

import Skeleton from "@/shared/components/Skeleton";

import GroundedSources from "../GroundedSources/GroundedSources";

import { styles } from "./styles";

interface OverviewProps {
  overview?: string;
  facts?: GroundedFact[];
  ready?: boolean;
  onExpand?: () => void;
}

export default function Overview({ overview, facts, ready = true, onExpand }: OverviewProps) {
  const [expanded, setExpanded] = useState(false);

  const text = overview?.trim();
  const expandable = !!text && !expanded;

  const handleExpand = () => {
    if (!expandable) return;
    onExpand?.();
    setExpanded(true);
  };

  if (!text && ready) {
    return <GroundedSources facts={facts} style={styles.sources} expandInitially />;
  }

  return (
    <View style={styles.wrapper}>
      {/* 개요 */}
      <View style={{ height: expanded ? undefined : 144, overflow: "hidden" }}>
        {text ? (
          <Animated.View entering={FadeIn.duration(300)}>
            <Text style={styles.overview} numberOfLines={expanded ? undefined : 6}>
              {text}
            </Text>
          </Animated.View>
        ) : (
          <View style={styles.overviewSkeletonContainer}>
            <Skeleton height={16} width="100%" opacity={0.4} />
            <Skeleton height={16} width="100%" opacity={0.4} />
            <Skeleton height={16} width="80%" opacity={0.4} />
            <Skeleton height={16} width="0%" opacity={0.4} />
            <Skeleton height={16} width="100%" opacity={0.4} />
            <Skeleton height={16} width="100%" opacity={0.4} />
          </View>
        )}
      </View>

      {/* 자세히 보기 버튼 */}
      <TouchableOpacity
        style={[styles.overviewButton, !expandable ? styles.invisible : null]}
        onPress={handleExpand}
        disabled={!expandable}
      >
        <MaterialIcons name={"expand-more"} size={20} style={styles.overviewButtonContent} />
        <Text style={styles.overviewButtonContent}>자세히 보기</Text>
      </TouchableOpacity>
      {ready && text && (
        <GroundedSources facts={facts} style={styles.sources} />
      )}
    </View>
  );
}
