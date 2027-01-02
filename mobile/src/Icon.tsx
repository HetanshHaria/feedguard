/* Line icons (24 × 24 grid, 1.75 stroke, round caps) drawn with react-native-svg.
   Same set as the website and the desktop app, and the four sack-state shapes of site/assets/icons.js. */
import React from "react";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { useC } from "./theme";

type El = ["p", string] | ["c", number, number, number] | ["r", number, number, number, number, number];

const ICONS = {
  home: [["p", "m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"], ["p", "M9 22V12h6v10"]],
  bell: [["p", "M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"], ["p", "M13.73 21a2 2 0 0 1-3.46 0"]],
  user: [["p", "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"], ["c", 12, 7, 4]],
  help: [["c", 12, 12, 10], ["p", "M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"], ["p", "M12 17h.01"]],
  settings: [["c", 12, 12, 3], ["p", "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"]],
  bluetooth: [["p", "m7 7 10 10-5 5V2l5 5L7 17"]],
  wifi: [["p", "M5 12.55a11 11 0 0 1 14.08 0"], ["p", "M1.42 9a16 16 0 0 1 21.16 0"], ["p", "M8.53 16.11a6 6 0 0 1 6.95 0"], ["p", "M12 20h.01"]],
  "wifi-off": [["p", "m2 2 20 20"], ["p", "M8.5 16.5a5 5 0 0 1 7 0"], ["p", "M2 8.82a15 15 0 0 1 4.17-2.65"], ["p", "M10.66 5c4.01-.36 8.14.9 11.34 3.76"], ["p", "M16.85 11.25a10 10 0 0 1 2.22 1.68"], ["p", "M5 13a10 10 0 0 1 5.24-2.76"], ["p", "M12 20h.01"]],
  battery: [["r", 2, 7, 16, 10, 2], ["p", "M22 11v2"]],
  thermometer: [["p", "M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0z"]],
  activity: [["p", "M22 12h-4l-3 9L9 3l-3 9H2"]],
  "alert-triangle": [["p", "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3z"], ["p", "M12 9v4M12 17h.01"]],
  check: [["p", "M20 6 9 17l-5-5"]],
  "check-circle": [["c", 12, 12, 10], ["p", "m9 12 2 2 4-4"]],
  x: [["p", "M18 6 6 18M6 6l12 12"]],
  refresh: [["p", "M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"], ["p", "M21 3v5h-5"], ["p", "M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"], ["p", "M8 16H3v5"]],
  share: [["c", 18, 5, 3], ["c", 6, 12, 3], ["c", 18, 19, 3], ["p", "m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98"]],
  mail: [["r", 2, 4, 20, 16, 2], ["p", "m22 7-10 6L2 7"]],
  play: [["p", "m7 4 13 8-13 8z"]],
  key: [["c", 7.5, 15.5, 5.5], ["p", "m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"]],
  "map-pin": [["p", "M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"], ["c", 12, 10, 3]],
  clock: [["c", 12, 12, 10], ["p", "M12 6v6l4 2"]],
  info: [["c", 12, 12, 10], ["p", "M12 16v-4M12 8h.01"]],
  "arrow-right": [["p", "M5 12h14M12 5l7 7-7 7"]],
  phone: [["p", "M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"]],
  globe: [["c", 12, 12, 10], ["p", "M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"]],
  smartphone: [["r", 5, 2, 14, 20, 2], ["p", "M12 18h.01"]],
  package: [["p", "m7.5 4.27 9 5.15M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"], ["p", "M3.3 7 12 12l8.7-5M12 22V12"]],
  "bar-chart": [["p", "M3 3v18h18"], ["p", "M8 17v-5M13 17V8M18 17v-9"]],
  "chevron-right": [["p", "m9 18 6-6-6-6"]],
  "chevron-down": [["p", "m6 9 6 6 6-6"]],
  "arrow-left": [["p", "M19 12H5M12 19l-7-7 7-7"]],
  plus: [["p", "M12 5v14M5 12h14"]],
  map: [["p", "M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"], ["p", "M9 4v14M15 6v14"]],
  list: [["p", "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"]],
  file: [["p", "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"], ["p", "M14 2v6h6M16 13H8M16 17H8"]],
  edit: [["p", "M12 20h9"], ["p", "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"]],
  trash: [["p", "M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"]],
  sun: [["c", 12, 12, 4], ["p", "M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"]],
  moon: [["p", "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"]],
  contrast: [["c", 12, 12, 9], ["p", "M12 3a9 9 0 0 0 0 18z"]],
  "log-out": [["p", "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"], ["p", "m16 17 5-5-5-5"], ["p", "M21 12H9"]]
} satisfies Record<string, El[]>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 20, color, width = 1.75 }: { name: IconName; size?: number; color?: string; width?: number }) {
  const C = useC();
  if (!color) color = C.text;     // default: body text colour of the active theme
  const els = ICONS[name] as El[];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
      {els.map((e, k) =>
        e[0] === "p" ? <Path key={k} d={e[1]} /> :
        e[0] === "c" ? <Circle key={k} cx={e[1]} cy={e[2]} r={e[3]} /> :
        <Rect key={k} x={e[1]} y={e[2]} width={e[3]} height={e[4]} rx={e[5]} />)}
    </Svg>
  );
}

/** 0 learning, 1 fine, 2 use first, 3 do not feed, null no probe. Always shown with its word. */
export type State = 0 | 1 | 2 | 3 | null;
export function StateIcon({ state, size = 26 }: { state: State; size?: number }) {
  const C = useC(), c = C.state[state ?? "n"];
  const cut = { stroke: C.card, strokeWidth: 2.6, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {state === 0 && <Path d="M6 2h12M6 22h12M7 2c0 6 10 6 10 10S7 16 7 22M17 2c0 6-10 6-10 10s10 4 10 10" fill="none" stroke={c} strokeWidth={2} strokeLinecap="round" />}
      {state === 1 && <><Circle cx={12} cy={12} r={11} fill={c} /><Path d="m7 12.5 3.4 3.4L17.2 9" {...cut} /></>}
      {state === 2 && <><Path d="M12 1.5 23.3 21.5H.7z" fill={c} /><Path d="M12 8.5v6M12 18v.2" {...cut} /></>}
      {state === 3 && <><Path d="M7.4 1h9.2L23 7.4v9.2L16.6 23H7.4L1 16.6V7.4z" fill={c} /><Path d="m8 8 8 8M16 8l-8 8" {...cut} /></>}
      {state === null && <Circle cx={12} cy={12} r={10} fill="none" stroke={c} strokeWidth={2} strokeDasharray="4 3" />}
    </Svg>
  );
}
