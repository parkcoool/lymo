import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useRef, useState } from "react";
import {
  LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
  type DimensionValue,
  Animated,
  Easing,
} from "react-native";
import { useReducedMotion } from "react-native-reanimated";

import usePlayerQueriesEnabled from "@/shared/hooks/usePlayerQueriesEnabled";
import useWindowFocus from "@/shared/hooks/useWindowFocus";

import { styles } from "./Skeleton.styles";

interface SkeletonProps {
  width?: DimensionValue;
  height?: DimensionValue;
  borderRadius?: number;
  opacity?: number;
  style?: StyleProp<ViewStyle>;
}

export default function Skeleton({
  width = "100%",
  height = 16,
  borderRadius = 8,
  opacity = 0.7,
  style,
}: SkeletonProps) {
  const reducedMotion = useReducedMotion();
  const enabled = usePlayerQueriesEnabled();
  const focused = useWindowFocus();
  const animate = enabled && focused && !reducedMotion;
  const [containerWidth, setContainerWidth] = useState(0);
  const shimmerTranslate = useRef(new Animated.Value(-1)).current;
  const animatedOpacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!animate) {
      animatedOpacity.setValue(opacity);
      return;
    }
    shimmerTranslate.setValue(-1);
    const shimmerLoop = Animated.loop(
      Animated.timing(shimmerTranslate, {
        toValue: 1,
        duration: 1500,
        easing: Easing.ease,
        useNativeDriver: true,
      })
    );
    shimmerLoop.start();

    // Cached tracks can resolve before any placeholder needs to appear.
    const fadeIn = Animated.sequence([
      Animated.delay(300),
      Animated.timing(animatedOpacity, {
        toValue: 0.8 * opacity,
        duration: 300,
        easing: Easing.ease,
        useNativeDriver: true,
      }),
    ]);
    fadeIn.start();

    return () => {
      fadeIn.stop();
      shimmerLoop.stop();
    };
  }, [animate, animatedOpacity, opacity, shimmerTranslate]);

  const translateX = shimmerTranslate.interpolate({
    inputRange: [-1, 1],
    outputRange: [-containerWidth, containerWidth],
  });

  const handleLayout = (event: LayoutChangeEvent) => {
    const { width } = event.nativeEvent.layout;
    setContainerWidth(width);
  };

  return (
    <Animated.View
      style={[
        styles.container,
        { width, height, borderRadius },
        style,
        { opacity: animatedOpacity },
      ]}
      onLayout={handleLayout}
    >
      {animate && <Animated.View style={[styles.shimmerWrapper, { transform: [{ translateX }] }]}>
        <LinearGradient
          colors={["#ffffff00", "#ffffff2a", "#ffffff00"]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.shimmer}
        />
      </Animated.View>}
    </Animated.View>
  );
}
