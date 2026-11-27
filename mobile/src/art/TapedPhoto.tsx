import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { AppText } from "../ui/AppText";
import { colour } from "../ui/tokens";

type Props = { rotation?: number; caption?: string; tapes?: 0 | 1 | 2; children: ReactNode };

function Tape({ style }: { style: object }) {
  return (
    <View
      testID="tape"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={[styles.tape, style]}
    />
  );
}

/** Pure white instant-photo frame held on with yellow tape. Square corners, no shadow. */
export function TapedPhoto({ rotation = -2, caption, tapes = 1, children }: Props) {
  return (
    <View style={[styles.frame, { transform: [{ rotate: `${rotation}deg` }] }]}>
      {children}
      {caption ? (
        <View style={styles.caption}>
          <AppText variant="caption" colour="navy" numberOfLines={1}>
            {caption}
          </AppText>
        </View>
      ) : null}
      {tapes > 0 ? <Tape style={styles.tapeTop} /> : null}
      {tapes === 2 ? <Tape style={styles.tapeSide} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    backgroundColor: colour.white,
    paddingTop: 11,
    paddingHorizontal: 11,
    paddingBottom: 40,
    borderRadius: 0,
  },
  caption: { position: "absolute", left: 11, right: 11, bottom: 6, height: 30, justifyContent: "center" },
  tape: {
    position: "absolute",
    width: 84,
    height: 24,
    backgroundColor: colour.yellow,
    opacity: 0.85,
  },
  tapeTop: { top: -12, left: "50%", marginLeft: -42, transform: [{ rotate: "-8deg" }] },
  tapeSide: { bottom: 8, right: -28, transform: [{ rotate: "-8deg" }] },
});
