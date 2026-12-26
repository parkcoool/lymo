import { Image as ExpoImage, type ImageRef } from "expo-image";
import { memo, useState } from "react";
import { Image, StyleSheet, View } from "react-native";

import { coverUri } from "@/shared/utils/coverTone";

const palettes = [
  ["#76A5AC", "#366B78", "#112932"],
  ["#F89573", "#AA4830", "#51201B"],
  ["#EFAB8A", "#89516E", "#301A33"],
  ["#CFD1DA", "#4C4E51", "#202022"],
  ["#F3C7A2", "#B8673B", "#442F28"],
  ["#BBC19F", "#61704B", "#212D1C"],
  ["#EA959D", "#AD4951", "#512331"],
  ["#E7BEB2", "#668A9F", "#433542"],
  ["#ADC14D", "#3151AA", "#172752"],
] as const;

function edition(title: string) {
  let index = 0;
  for (let i = 0; i < title.length; i++) index = (index * 31 + title.charCodeAt(i)) >>> 0;
  return index % palettes.length;
}

export function albumPalette(title: string) {
  return palettes[edition(title)];
}

export const moonArt = require("../../../assets/covers/moon.webp");
const paletteArt = require("../../../assets/covers/palette.webp");

// One illustrated contact sheet for recordings with missing or inaccessible
// covers. Each window takes one tile, inset slightly to avoid adjacent edges.
const Artwork = memo(function Artwork({ title, uri, image, size, radius = 9, sample = false, fallback, testID }: {
  testID?: string; title: string; uri?: string | null; image?: ImageRef; size: number; radius?: number; sample?: boolean; fallback?: number;
}) {
  const [failed, setFailed] = useState<string | ImageRef>();
  const index = fallback ?? edition(title);
  const source = coverUri(uri);
  const target = image ?? source;
  const persistent = !image && !!source && /^https:/i.test(source);
  const unit = size * 1.025;
  const pad = (unit - size) / 2;
  return <View testID={testID} style={[styles.frame, { width: size, height: size, borderRadius: radius }]}>
    {sample ? <Image source={moonArt} resizeMode="cover" style={styles.cover} accessible={false} fadeDuration={0} /> :
      target && target !== failed ? <ExpoImage source={image ?? { uri: source }} contentFit="cover" transition={120}
        cachePolicy={persistent ? "memory-disk" : "none"} style={styles.cover} onError={() => setFailed(target)} accessible={false} /> :
      <Image source={paletteArt} resizeMode="cover" accessible={false} fadeDuration={0}
        style={{ width: unit * 3, height: unit * 3, top: -Math.floor(index / 3) * unit - pad,
          left: -(index % 3) * unit - pad, position: "absolute" }} />}
  </View>;
});

export default Artwork;
const styles = StyleSheet.create({
  frame: { overflow: "hidden", backgroundColor: "#222227" },
  cover: { width: "100%", height: "100%" },
});
