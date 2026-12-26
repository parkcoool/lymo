import { Image, type ImageRef } from "expo-image";
import { useEffect, useState } from "react";

import { coverTone, coverUri } from "@/shared/utils/coverTone";

type Cover = { uri: string; image: ImageRef; tone?: string; inline?: never };

// Hold a single bounded native image for the visible cover and its backdrop.
// No large data URIs in query keys, logs or a long-lived JS cache.
export default function useAlbumCover(value?: string | null): Cover | { inline: string; image?: never; tone?: never } | undefined {
  const source = coverUri(value);
  const uri = source && /^https:/i.test(source) ? source : undefined;
  const [cover, setCover] = useState<Cover>();
  useEffect(() => {
    setCover(undefined);
    if (!uri) return;
    let live = true;
    let ref: ImageRef | undefined;
    void Image.loadAsync(uri, { maxWidth: 512, maxHeight: 512 }).then(async image => {
      if (!live) {
        image.release();
        return;
      }
      ref = image;
      setCover({ uri, image });
      const tone = coverTone(await Image.generateBlurhashAsync(image, [1, 1]));
      if (live && tone) setCover({ uri, image, tone });
    }).catch(() => {
      // Missing art uses an illustrated sleeve. A failed color sample must
      // leave the visible cover in place and use the title's fallback palette.
    });
    return () => {
      live = false;
      ref?.release();
    };
  }, [uri]);
  if (source && !uri) return { inline: source };
  return cover?.uri === uri ? cover : undefined;
}
