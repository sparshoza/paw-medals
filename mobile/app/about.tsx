import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { startOverAt } from "../src/session/startOver";
import { asProblem } from "../src/api/problem";
import { problemMessage } from "../src/api/messages";
import { config } from "../src/config";
import { benchmarkLine } from "../src/domain/benchmark";
import { useSession } from "../src/session/session";
import { AppText } from "../src/ui/AppText";
import { Button } from "../src/ui/Button";
import { ExternalLink } from "../src/ui/ExternalLink";
import { InlineNotice } from "../src/ui/InlineNotice";
import { Screen } from "../src/ui/Screen";
import { Sheet } from "../src/ui/Sheet";
import { space } from "../src/ui/tokens";

function expiry(iso: string): string | null {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return null;
  // US style like the race dates elsewhere: "Nov 29 at 2:16 AM", in the device's time zone.
  const day = at.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  const time = at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  return `${day} at ${time}`;
}

function Section({ title, children }: { title: string; children: string }) {
  return (
    <View style={styles.section}>
      <AppText variant="h3" role="heading" level={2}>
        {title}
      </AppText>
      <AppText variant="body">{children}</AppText>
    </View>
  );
}

export default function About() {
  const { session, start } = useSession();
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clears = session ? expiry(session.expiresAt) : null;

  async function fresh() {
    setPending(true);
    setError(null);
    try {
      const next = await start();
      setConfirming(false);
      startOverAt(next.personaDogId ? "/home" : "/dogs/new");
    } catch (e) {
      setError(problemMessage(asProblem(e)));
    } finally {
      setPending(false);
    }
  }

  return (
    <Screen ground="light" title="About this demo">
      <View style={styles.section}>
        <AppText variant="body">
          Paw Medals is a demo with synthetic data. Every dog, walk and photo is invented. The checks are real:
          the server validates every run you send it.
        </AppText>
      </View>
      <Section title="What the server checks">
        The distance, the speed, jumps between points, gaps in the track and how densely the points are spaced.
        It also needs both selfies to be taken inside the run session.
      </Section>
      <Section title="What it does not prove">
        {
          "Run times come from the phone's GPS timestamps and are not cross-checked against the server clock. The live-camera guarantee exists in the native app only. The web demo replays recorded synthetic tracks and attaches invented photos."
        }
      </Section>
      <View style={styles.section}>
        <AppText variant="h3" role="heading" level={2}>
          Look at the code
        </AppText>
        <View style={styles.links}>
          <ExternalLink label="Code on GitHub" url={config.repoUrl} />
          <ExternalLink label="Benchmarks" url={config.benchmarksUrl} />
          {config.portfolioUrl ? <ExternalLink label="Sparsh Oza's portfolio" url={config.portfolioUrl} /> : null}
        </View>
        <AppText variant="small" colour="inkMuted">
          {benchmarkLine()}
        </AppText>
      </View>
      <View style={styles.section}>
        <AppText variant="h3" role="heading" level={2}>
          Your sandbox
        </AppText>
        <AppText variant="body">
          {clears
            ? `Your sandbox clears on ${clears}. Everything in it is private to this browser or phone.`
            : "Your sandbox is private and clears itself after a day."}
        </AppText>
        <Button kind="secondary" label="Start a fresh sandbox" onPress={() => setConfirming(true)} />
      </View>
      <Sheet
        open={confirming}
        onClose={() => {
          if (!pending) setConfirming(false);
        }}
        title="Start a fresh sandbox"
      >
        <View style={styles.confirm}>
          <AppText variant="body">This leaves your current dogs and runs behind.</AppText>
          {error ? <InlineNotice kind="error">{error}</InlineNotice> : null}
          <Button
            kind="primary"
            label="Start a new sandbox"
            pending={pending}
            pendingLabel="Setting up your sandbox"
            onPress={() => void fresh()}
          />
        </View>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.s8 },
  links: { flexDirection: "row", flexWrap: "wrap", columnGap: space.s20 },
  confirm: { gap: space.s12 },
});
