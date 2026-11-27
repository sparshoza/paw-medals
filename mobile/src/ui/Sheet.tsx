import { useEffect, useRef, useState, type ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { SafeAreaView } from "react-native-safe-area-context";
import { isWeb } from "../platform";
import { AppText } from "./AppText";
import { Button } from "./Button";
import { SurfaceProvider } from "./context";
import { trapTarget, type FocusableLike } from "./focusTrap";
import { colour, motion, radius, space } from "./tokens";

type Props = {
  open: boolean;
  onClose(): void;
  title: string;
  children: ReactNode;
  /** False when the content scrolls itself (a list), to avoid nesting scrollers. */
  scroll?: boolean;
};

const OFFSET = 600;

/**
 * Bottom sheet on native, centred dialog on web, always with a visible Close button.
 * Translate over 200 ms; under reduced motion an opacity fade over 120 ms.
 */
export function Sheet({ open, onClose, title, children, scroll = true }: Props) {
  const web = isWeb();
  const reduced = useReducedMotion();
  const [prevOpen, setPrevOpen] = useState(open);
  const [leaving, setLeaving] = useState(false);
  const progress = useSharedValue(0);

  // The element that opened the sheet, so focus can go back to it on close (web).
  const [trigger, setTrigger] = useState<FocusableLike | null>(null);
  const dialogRef = useRef<FocusableLike | null>(null);
  const titleRef = useRef<FocusableLike | null>(null);

  if (open !== prevOpen) {
    setPrevOpen(open);
    setLeaving(!open);
    if (web && open && typeof document !== "undefined") {
      setTrigger(document.activeElement as FocusableLike | null);
    }
  }

  useEffect(() => {
    if (!web) return;
    if (open) {
      const t = setTimeout(() => titleRef.current?.focus?.(), 0);
      return () => clearTimeout(t);
    }
    trigger?.focus?.();
  }, [open, web, trigger]);

  function onKeyDown(e: { nativeEvent?: { key?: string; shiftKey?: boolean }; key?: string; shiftKey?: boolean; preventDefault?: () => void }) {
    const key = e.nativeEvent?.key ?? e.key;
    if (key === "Escape") {
      e.preventDefault?.();
      onClose();
      return;
    }
    if (key !== "Tab" || !dialogRef.current || typeof document === "undefined") return;
    const target = trapTarget(
      dialogRef.current,
      document.activeElement,
      (e.nativeEvent?.shiftKey ?? e.shiftKey) === true,
    );
    if (target) {
      e.preventDefault?.();
      target.focus?.();
    }
  }

  useEffect(() => {
    if (open) {
      progress.set(
        withTiming(1, { duration: reduced ? motion.fast : motion.base, easing: motion.enter }),
      );
      return;
    }
    const duration = reduced ? motion.fast : motion.base;
    progress.set(withTiming(0, { duration, easing: motion.leave }));
    const t = setTimeout(() => setLeaving(false), duration);
    return () => clearTimeout(t);
  }, [open, progress, reduced]);

  const panelStyle = useAnimatedStyle(() => {
    const p = progress.get();
    if (reduced || web) return { opacity: p };
    return { opacity: 1, transform: [{ translateY: (1 - p) * OFFSET }] };
  });
  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.get() * 0.6 }));

  if (!open && !leaving) return null;

  const body = (
    <SurfaceProvider surface="white" card>
      <View style={styles.header}>
        <View
          style={styles.title}
          ref={(el) => {
            titleRef.current = el as unknown as FocusableLike | null;
          }}
          tabIndex={-1}
        >
          <AppText variant="h3" role="heading">
            {title}
          </AppText>
        </View>
        <Button kind="secondary" label="Close" onPress={onClose} />
      </View>
      {scroll ? (
        <ScrollView style={styles.scroll} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={styles.scroll}>{children}</View>
      )}
    </SurfaceProvider>
  );

  return (
    <Modal
      transparent
      visible
      animationType="none"
      onRequestClose={onClose}
      supportedOrientations={["portrait", "landscape"]}
    >
      <View style={[styles.root, web ? styles.rootWeb : styles.rootNative]}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.backdrop, backdropStyle]} pointerEvents="none" />
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          style={StyleSheet.absoluteFill}
          onPress={onClose}
        />
        {web ? (
          <Animated.View
            ref={(el: unknown) => {
              dialogRef.current = el as FocusableLike | null;
            }}
            accessibilityViewIsModal
            role="dialog"
            aria-modal
            aria-label={title}
            onKeyDown={onKeyDown}
            style={[styles.panel, styles.panelWeb, panelStyle]}
          >
            {body}
          </Animated.View>
        ) : (
          <Animated.View accessibilityViewIsModal style={[styles.panel, styles.panelNative, panelStyle]}>
            <SafeAreaView edges={["bottom"]}>{body}</SafeAreaView>
          </Animated.View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  rootWeb: { alignItems: "center", justifyContent: "center", padding: space.gutter },
  rootNative: { justifyContent: "flex-end" },
  backdrop: { backgroundColor: colour.navy },
  panel: { backgroundColor: colour.white, padding: space.cardPadding, maxHeight: "85%" },
  panelWeb: { width: "100%", maxWidth: 440, borderRadius: radius.card },
  panelNative: {
    borderTopLeftRadius: radius.card,
    borderTopRightRadius: radius.card,
  },
  header: { flexDirection: "row", alignItems: "center", gap: space.s12, marginBottom: space.s12 },
  title: { flex: 1 },
  scroll: { flexGrow: 0 },
});
