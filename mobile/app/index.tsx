import { useEffect, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { router } from "expo-router";
import Svg, { Path } from "react-native-svg";
import { asProblem } from "../src/api/problem";
import { problemMessage } from "../src/api/messages";
import { decorativeSvg } from "../src/art/hidden";
import { DogIllustration } from "../src/art/DogIllustration";
import { MedalStamp } from "../src/art/MedalStamp";
import { TapedPhoto } from "../src/art/TapedPhoto";
import { config } from "../src/config";
import { benchmarkLine } from "../src/domain/benchmark";
import { useApi, useSession } from "../src/session/session";
import { AppText } from "../src/ui/AppText";
import { Button } from "../src/ui/Button";
import { ColourCard } from "../src/ui/ColourCard";
import { ExternalLink } from "../src/ui/ExternalLink";
import { Flag, Medal, Pause, type IconProps } from "../src/ui/icons";
import { InlineNotice } from "../src/ui/InlineNotice";
import { Screen } from "../src/ui/Screen";
import { colour, space } from "../src/ui/tokens";

const WIDE = 900;

const NOTE =
  "This is a demo with synthetic data. Every dog, walk and photo is invented. Your sandbox is private and clears itself after a day.";

const TRY: { Icon: (p: IconProps) => React.JSX.Element; text: string }[] = [
  {
    Icon: Flag,
    text: "Run this week's 5K and watch the server validate the GPS track",
  },
  {
    Icon: Pause,
    text: "Send a track that skips ahead 140 m in four seconds and see it held for review",
  },
  {
    Icon: Medal,
    text: "Finish the 100 mile challenge and open the reward box",
  },
];

const HIDDEN = {
  pointerEvents: "none",
  accessibilityElementsHidden: true,
  importantForAccessibility: "no-hide-descendants",
  "aria-hidden": true,
} as const;

type Goal = "demo" | "own";

export default function Landing() {
  const { session, ready, start, endedReason } = useSession();
  const api = useApi();
  const { width } = useWindowDimensions();
  const wide = width >= WIDE;
  const [busy, setBusy] = useState<Goal | null>(null);
  const [failure, setFailure] = useState<{
    goal: Goal;
    message: string;
  } | null>(null);
  const blocked = config.apiUrlError !== null;

  // Wakes a sleeping free-tier server. The result only matters if the later calls fail too.
  useEffect(() => {
    if (config.apiUrlError) return;
    void (async () => {
      try {
        await api.GET("/api/v1/health");
      } catch {
        // ignored on purpose
      }
    })();
  }, [api]);

  async function go(goal: Goal) {
    setBusy(goal);
    setFailure(null);
    try {
      const active = session ?? (await start());
      router.replace(
        goal === "own" || !active.personaDogId ? "/dogs/new" : "/home",
      );
    } catch (e) {
      setFailure({ goal, message: problemMessage(asProblem(e)) });
    } finally {
      setBusy(null);
    }
  }

  const idle = busy === null && ready && !blocked;
  const startLabel = session
    ? "Pick up where you left off"
    : width < 360
      ? "Start the demo"
      : "Start the demo with Biscuit";

  const hero = (
    <ColourCard variant="cobalt">
      <View style={styles.photoRow}>
        <TapedPhoto rotation={5} caption="Biscuit, 100 miles!">
          <View>
            <DogIllustration division="medium" size={118} ground="marigold" />
            <View style={styles.medal} {...HIDDEN}>
              <MedalStamp size={44} finished />
            </View>
          </View>
        </TapedPhoto>
        {width >= 360 ? (
          <Svg
            width={110}
            height={110}
            viewBox="0 0 110 110"
            style={styles.route}
            pointerEvents="none"
            {...decorativeSvg()}
          >
            <Path
              d="M4 100 C 30 96, 20 56, 54 58 S 84 20, 106 8"
              fill="none"
              stroke={colour.yellow}
              strokeWidth={4}
              strokeLinecap="round"
              strokeDasharray="2 9"
            />
          </Svg>
        ) : null}
      </View>
      {/* Below 360 px the h1 size sets the line in four lines and pushes the button down. */}
      <AppText variant={width < 360 ? "h2" : "h1"} role="heading" level={2}>
        Walk it together, frame it forever
      </AppText>
      <AppText variant="body" colour="onCobaltSoft" style={styles.pitch}>
        Your walks add up to a real medal, a charm for their collar and your
        finish selfie, framed.
      </AppText>
      <View style={styles.actions}>
        <Button
          kind="primary"
          label={startLabel}
          pending={busy === "demo"}
          pendingLabel="Setting up your sandbox"
          disabled={!idle && busy !== "demo"}
          onPress={() => (session ? router.replace("/home") : void go("demo"))}
        />
        <Button
          kind="text"
          label="Add your own dog instead"
          disabled={!idle}
          onPress={() =>
            session ? router.replace("/dogs/new") : void go("own")
          }
        />
      </View>
    </ColourCard>
  );

  const notices = (
    <>
      {config.apiUrlError ? (
        <InlineNotice kind="error">{config.apiUrlError}</InlineNotice>
      ) : null}
      {failure ? (
        <InlineNotice
          kind="error"
          action={{ label: "Try again", onPress: () => void go(failure.goal) }}
        >
          {failure.message}
        </InlineNotice>
      ) : null}
      {endedReason === "expired" ? (
        <InlineNotice kind="info">
          {problemMessage({
            type: "session-expired",
            title: "",
            status: 401,
            detail: "",
          })}
        </InlineNotice>
      ) : null}
    </>
  );

  const note = (
    <AppText variant="body" colour="white">
      {NOTE}
    </AppText>
  );

  const more = (
    <>
      <View style={styles.try}>
        <AppText variant="h3" role="heading" level={2}>
          What you can try
        </AppText>
        {TRY.map(({ Icon, text }) => (
          <View key={text} style={styles.tryRow}>
            <View {...HIDDEN}>
              <Icon size={24} colour={colour.yellow} />
            </View>
            <View style={styles.tryText}>
              <AppText variant="body">{text}</AppText>
            </View>
          </View>
        ))}
      </View>
      <View style={styles.links}>
        <ExternalLink label="Code on GitHub" url={config.repoUrl} />
        <ExternalLink label="Benchmarks" url={config.benchmarksUrl} />
        {config.portfolioUrl ? (
          <ExternalLink
            label="Sparsh Oza's portfolio"
            url={config.portfolioUrl}
          />
        ) : null}
      </View>
      <AppText variant="small" colour="onNavyMuted">
        {benchmarkLine()}
      </AppText>
    </>
  );

  return (
    <Screen ground="navy">
      <View style={[styles.page, wide && styles.pageWide]}>
        <View style={[styles.col, wide && styles.colWide]}>
          <AppText variant="h3" role="heading" level={1}>
            Paw Medals
          </AppText>
          {hero}
          {wide ? null : note}
          {wide ? null : notices}
        </View>
        <View
          style={[styles.col, wide && styles.colWide, wide && styles.colSide]}
        >
          {wide ? notices : null}
          {wide ? note : null}
          {more}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  page: { width: "100%", maxWidth: 1080, alignSelf: "center", gap: space.s24 },
  pageWide: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: space.s48,
    paddingTop: space.s32,
  },
  col: { gap: space.cardGap, minWidth: 0 },
  colWide: { flex: 1 },
  colSide: { paddingTop: space.s32 },
  photoRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: space.s14,
    paddingTop: space.s8,
  },
  medal: { position: "absolute", right: -8, bottom: -10 },
  route: { marginLeft: space.s8, flexShrink: 1 },
  pitch: { marginTop: space.s8 },
  actions: { marginTop: space.s18, gap: space.s8 },
  try: { gap: space.s12 },
  tryRow: { flexDirection: "row", gap: space.s12, alignItems: "flex-start" },
  tryText: { flex: 1 },
  links: { flexDirection: "row", flexWrap: "wrap", columnGap: space.s20 },
});
