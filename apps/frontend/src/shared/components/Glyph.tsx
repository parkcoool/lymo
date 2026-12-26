import Svg, { Circle, Path, Rect } from "react-native-svg";

import { colors } from "@/shared/constants/colors";

// The same 24-unit grid, caps and corners are used throughout the reader.
const paths = {
  home: "M3 9.8a2.1 2.1 0 0 1 .84-1.68l6.95-5a2.06 2.06 0 0 1 2.42 0l6.95 5A2.1 2.1 0 0 1 21 9.8v9.3a2 2 0 0 1-2 2h-4.5v-6.2a2.5 2.5 0 0 0-5 0v6.2H5a2 2 0 0 1-2-2z",
  library: "M4 4v16M9.5 4v16M14.3 4.6l4.2-.9 3.1 15.4-4.1 1z",
  back: "M14.8 4.8 7.6 12l7.2 7.2",
  next: "M9.5 5.5 16 12l-6.5 6.5",
  down: "M5 9.5 12 16.5 19 9.5",
  arrow: "M4 12h16m-6.6-6.6L20 12l-6.6 6.6",
  upRight: "M5 19 19 5M6 5h13v13",
  search: "M18 10.6a7.6 7.6 0 1 1-15.2 0 7.6 7.6 0 0 1 15.2 0zM15.9 16l5 5",
  settings: "M9.6 3.8 10.2 2h3.6l.6 1.8 1.9.8 1.8-.8 2.5 2.5-.8 1.8.8 1.8 1.4.5v3.2l-1.4.5-.8 1.8.8 1.8-2.5 2.5-1.8-.8-1.9.8-.6 1.8h-3.6l-.6-1.8-1.9-.8-1.8.8-2.5-2.5.8-1.8-.8-1.8-1.4-.5v-3.2l1.4-.5.8-1.8-.8-1.8 2.5-2.5 1.8.8zM15.5 12a3.5 3.5 0 1 0-7 0 3.5 3.5 0 1 0 7 0",
  tune: "M3 7h10m4.8 0H21M3 17h3.2M11 17h10M17.8 7a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 1 1 4.8 0zM11 17a2.4 2.4 0 1 1-4.8 0 2.4 2.4 0 1 1 4.8 0z",
  headphones: "M3 15.6V12a9 9 0 0 1 18 0v3.6M3 15a2 2 0 0 1 2-2h2.2c.55 0 1 .45 1 1v6a1 1 0 0 1-1 1H6a3 3 0 0 1-3-3zM21 15a2 2 0 0 0-2-2h-2.2a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1H18a3 3 0 0 0 3-3z",
  heart: "M20.1 5.4a5.6 5.6 0 0 0-7.9 0l-.2.2-.2-.2a5.6 5.6 0 0 0-7.9 7.9l7.32 7.26c.44.44 1.12.44 1.56 0l7.32-7.26a5.6 5.6 0 0 0 0-7.9Z",
  flag: "M5 21V4c5-4 9 3.6 15 0v10c-6 3.6-10-4-15 0",
  bookmark: "M5 5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4.5L5 21z",
  close: "m6 6 12 12M6 18 18 6",
  check: "m4 12.5 5.1 5.1L20 6.8",
  bell: "M19 9a7 7 0 0 0-14 0v3.8L3 16v1.5h18V16l-2-3.2zM9.7 20.5a3 3 0 0 0 4.6 0",
  globe: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM3 12h18M12 3c5 4.5 5 13.5 0 18-5-4.5-5-13.5 0-18Z",
  shield: "M12 2 4 5v6c0 4.5 2.8 8 8 11 5.2-3 8-6.5 8-11V5zM8.7 11.8l2.3 2.3 4.5-4.8",
  book: "M4 4c3-.8 5.8-.2 8 1.5 2.2-1.7 5-2.3 8-1.5v15c-3-.8-5.8-.2-8 1.5-2.2-1.7-5-2.3-8-1.5zM12 5.5v15",
  minus: "M5 12h14",
  stats: "M4 16v4M12 10v10M20 4v16",
  clock: "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3 2",
  sync: "M4 9a8.5 8.5 0 0 1 14.5-3L21 9M21 4v5h-5M20 15a8.5 8.5 0 0 1-14.5 3L3 15m0 5v-5h5",
  music: "M9 18V6l11-3v12M9 18a3 2.5 0 1 1-6 0 3 2.5 0 0 1 6 0ZM20 15a3 2.5 0 1 1-6 0 3 2.5 0 0 1 6 0Z",
  spark: "M10.5 3c-.7 6.7-2.9 8.3-8.5 9.4 5.6 1.1 7.8 2.9 8.5 9.1.7-6.2 2.9-8 8.5-9.1C13.4 11.3 11.2 9.7 10.5 3ZM19 2v6m-3-3h6",
  text: "M3 7V4h13v3M9.5 4v16M6.5 20h6M14 12v-2h8v2m-4-2v10m-2.5 0h5",
  smile: "M20.5 11.5A9 9 0 1 1 12.5 3M8 10v.7m6 0V10m-6 5c1.9 2.3 5.3 2.3 7.2 0M18.5 2v6m-3-3h6",
  wave: "M3 10v4M7.5 6v12M12 3v18M16.5 8v8M21 10v4",
  plus: "M5 12h14M12 5v14",
  play: "M6.5 4.5a1 1 0 0 1 1.5-.85l12.2 7.5a1 1 0 0 1 0 1.7L8 20.35a1 1 0 0 1-1.5-.85z",
  grid: "M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z",
  list: "M3 5h2M3 12h2M3 19h2M9 5h12M9 12h12M9 19h12",
  details: "M4 6h16M4 12h16M4 18h9",
};
export type IconName = keyof typeof paths | "record" | "dots" | "pause";

export default function Glyph({ name, color = colors.onBackground, size = 23, weight = 1.85, solid = false }: {
  name: IconName; color?: string; size?: number; weight?: number; solid?: boolean;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      {name === "record" ? <>
        <Circle cx={12} cy={12} r={10} fill="none" stroke={color} strokeWidth={weight} />
        <Circle cx={12} cy={12} r={3} fill={color} />
        <Path d="M5.5 12A6.5 6.5 0 0 1 12 5.5M18.5 12a6.5 6.5 0 0 1-6.5 6.5" stroke={color}
          strokeLinecap="round" strokeWidth={weight} fill="none" />
      </> : name === "dots" ? [5, 12, 19].map(x => <Circle key={x} cx={x} cy={12} r={1.65} fill={color} />) :
      name === "pause" ? [5.5, 14].map(x => <Rect key={x} x={x} y={4} width={4.5} height={16} rx={1} fill={color} />) :
      <Path d={paths[name]} fill={solid ? color : "none"} stroke={color} strokeWidth={weight}
        strokeLinecap="round" strokeLinejoin="round" fillRule="evenodd" />}
    </Svg>
  );
}
