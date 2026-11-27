import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import type { UseQueryResult } from "@tanstack/react-query";
import { router } from "expo-router";
import { asProblem } from "../api/problem";
import { problemMessage } from "../api/messages";
import { AppText } from "./AppText";
import { SurfaceProvider } from "./context";
import { InlineNotice } from "./InlineNotice";
import { space } from "./tokens";

type Props = {
  query: UseQueryResult<unknown>;
  ground: "light" | "navy";
  placeholder: ReactNode;
  children: ReactNode;
};

const WAKING_DELAY_MS = 3000;

/**
 * The three states of a read: static placeholder while loading (plus a plain line after 3 s,
 * because free hosting naps), an error card with a way out, or the children.
 */
export function QueryState({ query, ground, placeholder, children }: Props) {
  const pending = query.isPending;
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => setSlow(true), WAKING_DELAY_MS);
    return () => {
      clearTimeout(t);
      setSlow(false);
    };
  }, [pending]);

  if (pending) {
    return (
      <SurfaceProvider surface={ground}>
        <View style={styles.stack}>
          {placeholder}
          {slow ? (
            <AppText variant="body" style={styles.waking}>
              Waking the server. Free hosting naps between visits.
            </AppText>
          ) : null}
        </View>
      </SurfaceProvider>
    );
  }

  if (query.isError) {
    const problem = asProblem(query.error);
    if (problem.type === "sandbox-limit") {
      return (
        <InlineNotice
          kind="error"
          action={{ label: "Start a fresh sandbox", onPress: () => router.push("/about") }}
        >
          {`${problemMessage(problem)} Start a fresh one.`}
        </InlineNotice>
      );
    }
    return (
      <InlineNotice kind="error" action={{ label: "Try again", onPress: () => void query.refetch() }}>
        {problemMessage(problem)}
      </InlineNotice>
    );
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  stack: { gap: space.cardGap },
  waking: { paddingHorizontal: space.s4 },
});
