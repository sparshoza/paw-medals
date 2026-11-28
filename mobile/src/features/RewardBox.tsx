import { useRef, useState, type ReactNode } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import { router } from "expo-router";
import { problemMessage } from "../api/messages";
import { useAuthedImage, useEndSessionOn401, type AuthedImageState } from "../api/useAuthedImage";
import { config } from "../config";
import { shareMessage, fulfilmentItemText } from "../domain/copy";
import { isWeb } from "../platform";
import { useSession } from "../session/session";
import { AppText } from "../ui/AppText";
import { Button } from "../ui/Button";
import { focusColour, useSurface } from "../ui/context";
import { Badge } from "../art/Badge";
import { Camera, Rosette } from "../ui/icons";
import { InlineNotice } from "../ui/InlineNotice";
import { useEntrance } from "../ui/motion";
import { colour, size, space } from "../ui/tokens";
import { saveImage, shareImage } from "./share";

type Props =
  | { kind: "challenge"; enrollmentId: string; dogName: string; title: string }
  | { kind: "race"; runId: string; dogName: string; medalName: string; raceTitle: string; podium?: boolean };

const UNREACHABLE = "Could not reach the server. Check the connection and try again.";
const SHARE_FAILED = "The picture could not be shared. Try again.";
const SAVED = "Saved to your downloads.";

function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "dog";
}

/** The print rises 12 px as it appears (a plain fade under reduced motion). */
function Rise({ children }: { children: ReactNode }) {
  const style = useEntrance("rise");
  return <Animated.View style={[styles.fill, style]}>{children}</Animated.View>;
}

/** A white block of the final aspect ratio, so the layout does not jump when the picture lands. */
function ImageBox({
  testID,
  ratio,
  image,
  alt,
  rise = false,
}: {
  testID: string;
  ratio: number;
  image: AuthedImageState;
  alt: string;
  rise?: boolean;
}) {
  const picture =
    image.status === "ready" ? (
      <Image
        source={{ uri: image.uri }}
        accessibilityLabel={alt}
        accessibilityIgnoresInvertColors
        resizeMode="contain"
        style={styles.fill}
      />
    ) : null;
  return (
    <View testID={testID} style={[styles.box, { aspectRatio: ratio }]}>
      {picture ? rise ? <Rise>{picture}</Rise> : picture : null}
    </View>
  );
}

function DeskLink() {
  const { surface } = useSurface();
  const [focused, setFocused] = useState(false);
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel="Open the review desk"
      onPress={() => router.push("/desk")}
      onFocus={() => setFocused(isWeb())}
      onBlur={() => setFocused(false)}
      style={[
        styles.link,
        focused && {
          outlineStyle: "solid" as const,
          outlineWidth: size.focusRing,
          outlineOffset: size.focusOffset,
          outlineColor: focusColour(surface),
        },
      ]}
    >
      <AppText variant="bodyStrong" colour="white" style={styles.underline}>
        Open the review desk
      </AppText>
    </Pressable>
  );
}

function Item({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <View style={styles.item}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {icon}
      </View>
      <AppText variant="body">{text}</AppText>
    </View>
  );
}

/** What is in the box, the pictures, the honest shipping line and the share buttons. */
export function RewardBox(props: Props) {
  const token = useSession().session?.token ?? null;
  const web = isWeb();
  const challenge = props.kind === "challenge";
  const base = props.kind === "challenge" ? `/api/v1/enrollments/${props.enrollmentId}/reward` : `/api/v1/runs/${props.runId}`;
  const printPath = `${base}/print.png`;
  const secondPath = challenge ? `${base}/card.png` : `${base}/podium.png`;
  const print = useAuthedImage(printPath);
  // A race only reserves the podium slot when the run is a ranked top three; the print route 404s otherwise.
  const wantsSecond = challenge || props.podium === true;
  const second = useAuthedImage(wantsSecond ? secondPath : null);
  const endSession = useEndSessionOn401();
  const busy = useRef(false);
  const [sharing, setSharing] = useState<string | null>(null);
  const [note, setNote] = useState<{ kind: "info" | "error"; text: string } | null>(null);

  const subject = props.kind === "challenge" ? props.title : props.raceTitle;
  const dog = slug(props.dogName);
  const message = shareMessage(props.dogName, subject, config.demoUrl);
  const alt = `Framed finish photo of ${props.dogName}, ${subject}`;

  const printHidden = print.status === "missing" && (print.reason === "not-ranked" || print.reason === "not-finished");
  const printBroken =
    (print.status === "missing" && !printHidden) || print.status === "error";
  const secondReady = second.status === "ready";
  const secondShown = wantsSecond && (challenge ? second.status !== "missing" && second.status !== "error" : second.status === "loading" || secondReady);

  async function run(key: string, work: () => Promise<void>) {
    if (busy.current || !token) return;
    busy.current = true;
    setSharing(key);
    setNote(null);
    try {
      await work();
    } catch (e) {
      // An ended session sends the visitor to the start; any other failure is a retryable note.
      if (!endSession(e)) setNote({ kind: "error", text: SHARE_FAILED });
    } finally {
      busy.current = false;
      setSharing(null);
    }
  }
  // The loaded copy is passed along, so nothing is fetched between the tap and the share sheet.
  const share = (key: string, path: string, uri: string | undefined, filename: string) =>
    run(key, async () => {
      if (!token) return;
      const out = await shareImage({ path, token, filename, message, ...(uri ? { uri } : {}) });
      if (out === "downloaded") setNote({ kind: "info", text: SAVED });
    });
  const save = () =>
    run("save", async () => {
      if (!token) return;
      await saveImage(printPath, `${dog}-finish-photo.png`, token, print.status === "ready" ? print.uri : undefined);
      setNote({ kind: "info", text: SAVED });
    });
  const printUri = print.status === "ready" ? print.uri : undefined;
  const secondUri = second.status === "ready" ? second.uri : undefined;

  const secondLabel = challenge ? "Share the card" : "Share the podium print";
  const secondFile = challenge ? `${dog}-reward-card.png` : `${dog}-podium-print.png`;

  return (
    <View style={styles.stack}>
      {printHidden ? null : (
        <>
          <ImageBox testID="reward-print-box" ratio={4 / 5} image={print} alt={alt} rise />
          {printBroken ? (
            <InlineNotice
              kind="error"
              action={{ label: "Try again", onPress: print.retry }}
            >
              {print.status === "error"
                ? UNREACHABLE
                : problemMessage({ type: "reward-unavailable", title: "", status: 404, detail: "" })}
            </InlineNotice>
          ) : null}
        </>
      )}

      <AppText variant="h3" role="heading" level={2}>
        In the box
      </AppText>
      <View style={styles.list}>
        {props.kind === "challenge" ? (
          <>
            <Item icon={<Badge kind="medal" size={32} onNavy />} text={fulfilmentItemText("medal")} />
            <Item icon={<Badge kind="charm" size={32} onNavy />} text={fulfilmentItemText("collar-charm")} />
          </>
        ) : (
          <Item icon={<Badge kind="medal" size={32} onNavy />} text={props.medalName} />
        )}
        {printHidden ? null : (
          <Item icon={<Camera size={24} colour={colour.white} />} text={fulfilmentItemText("framed-print")} />
        )}
        {!challenge && secondReady ? (
          <Item icon={<Rosette size={24} colour={colour.white} />} text={fulfilmentItemText("podium-print")} />
        ) : null}
      </View>

      {secondShown ? (
        <ImageBox
          testID={challenge ? "reward-card-box" : "reward-podium-box"}
          ratio={challenge ? 3 / 2 : 1}
          image={second}
          alt={challenge ? `Reward card for ${props.dogName}, ${subject}` : `Podium print for ${props.dogName}, ${subject}`}
        />
      ) : null}

      <View style={styles.shipping}>
        <AppText variant="body">
          Shipping is simulated in this demo. The review desk shows the order waiting to be packed.
        </AppText>
        <DeskLink />
      </View>

      {note ? <InlineNotice kind={note.kind}>{note.text}</InlineNotice> : null}

      {/* On a run result "See the leaderboard" is the one primary, so both shares are secondary
          and sit side by side; on the challenge reward box sharing the photo is the primary. */}
      <View style={challenge ? styles.buttons : styles.shareRow}>
        <View style={challenge ? undefined : styles.shareItem}>
          <Button
            kind={challenge ? "primary" : "secondary"}
            label="Share the photo"
            pendingLabel="Sharing"
            pending={sharing === "print"}
            disabled={print.status !== "ready" || sharing !== null}
            onPress={() => void share("print", printPath, printUri, `${dog}-finish-photo.png`)}
          />
        </View>
        {secondReady ? (
          <View style={challenge ? undefined : styles.shareItem}>
            <Button
              kind="secondary"
              label={secondLabel}
              pendingLabel="Sharing"
              pending={sharing === "second"}
              disabled={sharing !== null}
              onPress={() => void share("second", secondPath, secondUri, secondFile)}
            />
          </View>
        ) : null}
      </View>
      {web && print.status === "ready" ? (
        <Button
          kind="text"
          label="Save"
          pendingLabel="Saving"
          pending={sharing === "save"}
          disabled={sharing !== null}
          disabledReason="Saving waits for the share to finish."
          onPress={() => void save()}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space.s18 },
  // Server pictures are shown as they are: full width, square corners, white while loading.
  box: { width: "100%", backgroundColor: colour.white, overflow: "hidden" },
  fill: { width: "100%", height: "100%" },
  list: { gap: space.s12 },
  item: { flexDirection: "row", alignItems: "center", gap: space.s12 },
  shipping: { gap: space.s8 },
  link: { minHeight: size.touch, justifyContent: "center", alignSelf: "flex-start" },
  underline: { textDecorationLine: "underline" },
  buttons: { gap: space.s12 },
  shareRow: { flexDirection: "row", flexWrap: "wrap", gap: space.s12 },
  // Two across from about 340 px, stacked below that (320 wide screens).
  shareItem: { flexGrow: 1, flexBasis: 150 },
});
