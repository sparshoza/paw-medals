import { useEffect } from "react";
import {
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from "react-native-reanimated";
import { motion } from "./tokens";

/** Scale 0.97 over 120 ms on press in, back on press out. None under reduced motion. */
export function usePressFeedback() {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return {
    style,
    onPressIn() {
      if (reduced) return;
      scale.set(withTiming(motion.pressScale, { duration: motion.fast, easing: motion.enter }));
    },
    onPressOut() {
      if (reduced) return;
      scale.set(withTiming(1, { duration: motion.fast, easing: motion.enter }));
    },
  };
}

export type EntranceKind = "stampLand" | "rise" | "fade";

const DURATION: Record<EntranceKind, number> = {
  stampLand: motion.base,
  rise: motion.slow,
  fade: motion.base,
};

/**
 * Brief 8 entrance moments, transform and opacity only. Under reduced motion every kind
 * is a 120 ms opacity fade with no transform.
 */
export function useEntrance(kind: EntranceKind, delayMs = 0) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.set(
      withDelay(
        delayMs,
        withTiming(1, {
          duration: reduced ? motion.fast : DURATION[kind],
          easing: motion.enter,
        }),
      ),
    );
  }, [progress, kind, delayMs, reduced]);

  return useAnimatedStyle(() => {
    const p = progress.get();
    if (reduced || kind === "fade") return { opacity: p };
    if (kind === "stampLand") {
      return { opacity: p, transform: [{ scale: interpolate(p, [0, 1], [1.15, 1]) }] };
    }
    return { opacity: p, transform: [{ translateY: interpolate(p, [0, 1], [12, 0]) }] };
  });
}
