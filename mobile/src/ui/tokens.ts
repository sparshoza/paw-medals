import type { TextStyle } from "react-native";
import { Easing } from "react-native-reanimated";

/** Brief 7.1 colours, keyed as in DESIGN.md. */
export const colour = {
  navy: "#1C1F3B",
  light: "#F4F6FC",
  white: "#FFFFFF",
  cobalt: "#3657E8",
  marigold: "#FFA63D",
  coral: "#C8402B",
  yellow: "#FFD27A",
  cobaltDeep: "#2C48C9",
  navyRaised: "#2A2F55",
  inkMuted: "#4A4E73",
  onNavyMuted: "#C9CFE6",
  onCobaltSoft: "#EEF1FF",
  outline: "#7C82A8",
  stampEmpty: "#FFC27A",
  tintLight: "#E4E8F7",
} as const;

export type ColourName = keyof typeof colour;

const bricolage = "BricolageGrotesque_700Bold";
const inter = "Inter_400Regular";
const interStrong = "Inter_600SemiBold";
const caveat = "Caveat_700Bold";
const tabularFigures: TextStyle["fontVariant"] = ["tabular-nums"];

export const type = {
  displayXL: {
    fontFamily: bricolage,
    fontSize: 64,
    lineHeight: 64,
    letterSpacing: -1,
    fontVariant: tabularFigures,
  },
  display: {
    fontFamily: bricolage,
    fontSize: 46,
    lineHeight: 46,
    letterSpacing: -0.5,
    fontVariant: tabularFigures,
  },
  h1: { fontFamily: bricolage, fontSize: 36, lineHeight: 38, letterSpacing: -0.5 },
  h2: { fontFamily: bricolage, fontSize: 26, lineHeight: 30 },
  h3: { fontFamily: bricolage, fontSize: 20, lineHeight: 24 },
  body: { fontFamily: inter, fontSize: 16, lineHeight: 25 },
  bodyStrong: { fontFamily: interStrong, fontSize: 16, lineHeight: 22 },
  label: { fontFamily: interStrong, fontSize: 15, lineHeight: 20 },
  small: { fontFamily: inter, fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: caveat, fontSize: 24, lineHeight: 26 },
  /** Times, distances and ranks that tick or align in columns. */
  tabular: { fontFamily: interStrong, fontSize: 16, lineHeight: 22, fontVariant: tabularFigures },
} as const satisfies Record<string, TextStyle>;

export type TypeName = keyof typeof type;

export const space = {
  s4: 4,
  s8: 8,
  s12: 12,
  s14: 14,
  s18: 18,
  s20: 20,
  s24: 24,
  s32: 32,
  s48: 48,
  gutter: 20,
  cardPadding: 18,
  cardGap: 14,
  sectionGap: 24,
} as const;

export const radius = {
  card: 24,
  button: 16,
  buttonOnCard: 12,
  input: 14,
  chip: 999,
  photo: 0,
  tabBar: 0,
} as const;

export const size = {
  buttonPrimary: 56,
  button: 48,
  input: 52,
  row: 64,
  tabBar: 64,
  touch: 44,
  touchRun: 48,
  routeStroke: 4,
  routeStrokeSmall: 3,
  focusRing: 3,
  focusOffset: 2,
} as const;

export const motion = {
  fast: 120,
  base: 200,
  slow: 280,
  enter: Easing.bezier(0.2, 0, 0, 1),
  leave: Easing.bezier(0.4, 0, 1, 1),
  pressScale: 0.97,
} as const;

/** Every ground or surface text can sit on. */
export type Ground =
  | "light"
  | "navy"
  | "white"
  | "cobalt"
  | "cobaltDeep"
  | "marigold"
  | "coral"
  | "yellow"
  | "stampEmpty"
  | "tintLight"
  | "navyRaised";

const c = colour;

/**
 * Allowed text colours per ground (DESIGN.md measured pairs). Coral is never a text
 * colour on a screen ground: errors are navy text with a coral icon. Coral only labels
 * an on-card button, which is a white ground.
 */
export const TEXT_PAIRS: Record<Ground, readonly string[]> = {
  navy: [c.white, c.onNavyMuted, c.yellow],
  navyRaised: [c.white, c.onNavyMuted],
  cobalt: [c.white, c.onCobaltSoft],
  cobaltDeep: [c.white],
  coral: [c.white],
  marigold: [c.navy],
  stampEmpty: [c.navy],
  yellow: [c.navy],
  light: [c.navy, c.inkMuted, c.cobalt],
  white: [c.navy, c.inkMuted, c.cobalt, c.coral],
  tintLight: [c.navy, c.inkMuted, c.cobalt],
};
