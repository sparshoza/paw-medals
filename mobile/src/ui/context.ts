import { createContext, createElement, useContext, useMemo, type ReactNode } from "react";
import { colour } from "./tokens";

/** What a child is drawn on: a screen ground or a colour card. */
export type Surface = "light" | "navy" | "white" | "cobalt" | "marigold" | "coral" | "navyRaised";
export type SurfaceValue = { surface: Surface; card: boolean };

const SurfaceContext = createContext<SurfaceValue>({ surface: "light", card: false });

export function SurfaceProvider({
  surface,
  card = false,
  children,
}: {
  surface: Surface;
  card?: boolean;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ surface, card }), [surface, card]);
  return createElement(SurfaceContext.Provider, { value }, children);
}

export function useSurface(): SurfaceValue {
  return useContext(SurfaceContext);
}

export function surfaceText(surface: Surface): { primary: string; muted: string } {
  switch (surface) {
    case "navy":
    case "navyRaised":
      return { primary: colour.white, muted: colour.onNavyMuted };
    case "cobalt":
      return { primary: colour.white, muted: colour.onCobaltSoft };
    case "coral":
      return { primary: colour.white, muted: colour.white };
    case "marigold":
      return { primary: colour.navy, muted: colour.navy };
    case "white":
    case "light":
      return { primary: colour.navy, muted: colour.inkMuted };
  }
}

/** Ring colour per ground: cobalt on light and white, yellow on dark and cobalt, navy on warm. */
export function focusColour(surface: Surface): string {
  switch (surface) {
    case "light":
    case "white":
      return colour.cobalt;
    case "marigold":
    case "coral":
      return colour.navy;
    default:
      return colour.yellow;
  }
}
