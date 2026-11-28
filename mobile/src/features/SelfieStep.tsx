import { useRef, useState, type ReactNode } from "react";
import { Image, Linking, StyleSheet, useWindowDimensions, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { problemMessage } from "../api/messages";
import { asProblem } from "../api/problem";
import { TapedPhoto } from "../art/TapedPhoto";
import { config } from "../config";
import type { Division } from "../domain/dogs";
import { isWeb } from "../platform";
import {
  attachDemoSelfie,
  discardPhoto,
  prepareUpload,
  selfieMode,
  uploadSelfie,
  type SelfieKind,
  type SelfieOut,
  type SelfieTarget,
} from "../run/camera";
import { useApi } from "../session/session";
import { AppText } from "../ui/AppText";
import { Button } from "../ui/Button";
import { Check } from "../ui/icons";
import { InlineNotice } from "../ui/InlineNotice";
import { colour, radius, space } from "../ui/tokens";
import { DEMO_SELFIE_BY_DIVISION, fanSelfies } from "./demoSelfies";

type Props = {
  kind: SelfieKind;
  target: SelfieTarget;
  /** Called with the new selfie id: on Continue for the demo photo, straight after upload on the phone. */
  onAttached(selfieId: string): void;
  /** The run or challenge is already over (409 no-active-session). */
  onClosed?(): void;
  /**
   * True (default): the photo line is the screen's one heading. False: the screen has its own
   * heading (the challenge finish) and the line is plain text under it.
   */
  titled?: boolean;
  /**
   * The size division of the run's or challenge's dog: the demo attaches that division's
   * picture. Undefined while it loads; the fan then stays empty and the note names no dog.
   */
  division?: Division | undefined;
};

type Photo = { uri: string };

const FAN_TILT = [-4, 0, 4];
/** TapedPhoto padding: 11 on each side. */
const FRAME_PAD = 22;
const FAN_OVERLAP = 40;
const FAN_HEIGHT = 220;
/** The web frame caps the column at 480; the gutter is 20 a side. */
const COLUMN_MAX = 480;
const GUTTER_TOTAL = 40;
/** Room left for the corners of the tilted end frames, so the fan never crosses the gutter. */
const TILT_ALLOWANCE = 14;
/** A 200 px frame: 178 px of picture inside the 11 px padding. */
const ATTACHED_PHOTO = 178;

const HEADLINE: Record<SelfieKind, string> = {
  start: "A photo of you two at the start line",
  finish: "And one at the finish. This one gets framed.",
};
const UNREACHABLE = "Could not reach the server. Check the connection and try again.";
const CAMERA_FAILED = "The camera could not take the photo. Try again.";

/**
 * Three taped demo pictures fanned in a fixed box, the dog's own division on top. Sizes are
 * pixels, never percentages: on the web a percentage-wide image inside an absolute frame is drawn
 * at its full natural size.
 */
function DemoFan({ division }: { division: Division | undefined }) {
  const { width } = useWindowDimensions();
  const photo = width < 360 ? 96 : 120;
  const frame = photo + FRAME_PAD;
  const room = Math.min(width, COLUMN_MAX) - GUTTER_TOTAL - TILT_ALLOWANCE;
  const photos = division ? fanSelfies(division) : [];
  const count = FAN_TILT.length;
  const step = Math.max(0, Math.min(frame - FAN_OVERLAP, (room - frame) / (count - 1)));
  const total = frame + step * (count - 1);
  return (
    <View style={styles.fan} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
      <View testID="demo-fan" style={{ width: total, height: FAN_HEIGHT }}>
        {photos.map((source, i) => (
          <View key={i} testID="fan-item" style={[styles.fanItem, { left: i * step, zIndex: i }]}>
            <TapedPhoto rotation={FAN_TILT[i] ?? 0} tapes={i === count - 1 ? 1 : 0}>
              <Image
                testID="demo-photo"
                source={source}
                style={[styles.thumb, { width: photo, height: photo }]}
                accessibilityIgnoresInvertColors
              />
            </TapedPhoto>
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * The attached state: the demo picture the server attached for this division, framed with a check
 * on its corner. Without a division (still loading, or a real camera upload) the frame is blank.
 */
export function AttachedPhoto({ label, division }: { label: string; division?: Division | undefined }) {
  return (
    <View style={styles.attached} accessibilityLiveRegion="polite">
      <View
        testID="attached-frame"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        aria-hidden
      >
        <TapedPhoto rotation={-3} tapes={1}>
          {division ? (
            <Image
              testID="attached-photo"
              source={DEMO_SELFIE_BY_DIVISION[division]}
              style={styles.attachedPhoto}
              accessibilityIgnoresInvertColors
            />
          ) : (
            <View style={styles.attachedPhoto} />
          )}
        </TapedPhoto>
        <View style={styles.checkDisc}>
          <Check size={20} colour={colour.navy} />
        </View>
      </View>
      <AppText variant="bodyStrong">{label}</AppText>
    </View>
  );
}

/** One request at a time, with a problem turned into one line of copy. */
function useAttachRunner(onClosed?: () => void) {
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(work: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      const problem = asProblem(e);
      setError(problem.type === "network" ? UNREACHABLE : problemMessage(problem, "selfie"));
      if (problem.type === "no-active-session") onClosed?.();
    } finally {
      busy.current = false;
      setPending(false);
    }
  }
  return { run, pending, error, setError };
}

function Headline({ kind, titled = true }: { kind: SelfieKind; titled?: boolean | undefined }) {
  if (!titled) return <AppText variant="body">{HEADLINE[kind]}</AppText>;
  return (
    <AppText variant="h1" role="heading" level={1}>
      {HEADLINE[kind]}
    </AppText>
  );
}

/** One tap attaches a canned demo photo. Never touches the camera module. */
function DemoPhotoStep({
  kind,
  target,
  onAttached,
  onClosed,
  variant,
  extra,
  titled,
  division,
}: Props & { variant: "web" | "phone"; extra?: ReactNode }) {
  const api = useApi();
  const { run, pending, error } = useAttachRunner(onClosed);
  const [attached, setAttached] = useState<string | null>(null);
  const useDemoPhoto = () =>
    run(async () => {
      const out = await attachDemoSelfie(api, kind, target);
      setAttached(out.selfie_id);
    });
  return (
    <View style={styles.stack}>
      <Headline kind={kind} titled={titled} />
      {attached ? <AttachedPhoto label="Demo photo attached" division={division} /> : <DemoFan division={division} />}
      <AppText variant="body" colour="onNavyMuted">
        {variant === "web"
          ? `On the phone app this step opens the live camera. The demo attaches an invented picture${division ? ` of a ${division} dog` : ""} instead, never yours.`
          : "The camera is off, so the demo attaches an invented picture instead, never yours."}
      </AppText>
      {error ? <InlineNotice kind="error">{error}</InlineNotice> : null}
      {attached ? (
        <Button kind="primary" label="Continue" onPress={() => onAttached(attached)} />
      ) : (
        <>
          <Button
            kind="primary"
            label="Use a demo photo"
            pendingLabel="Attaching"
            pending={pending}
            disabled={!division}
            disabledReason="Loading your dog's details"
            onPress={useDemoPhoto}
          />
          {extra}
        </>
      )}
    </View>
  );
}

function PermissionButtons({ request, primary }: { request(): void; primary: boolean }) {
  return (
    <>
      <Button kind={primary ? "primary" : "secondary"} label="Allow the camera" onPress={request} />
      <Button kind="secondary" label="Open settings" onPress={() => void Linking.openSettings()} />
    </>
  );
}

/** The live camera. The camera hooks live here so the web demo never loads them. */
function PhoneStep({ kind, target, onAttached, onClosed, titled, division }: Props) {
  const api = useApi();
  const mode = selfieMode(false, config.demoMode);
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const { run, pending, error, setError } = useAttachRunner(onClosed);
  const [photo, setPhoto] = useState<Photo | null>(null);
  /** Set after a successful upload and kept until unmount: a second tap must not send a second photo. */
  const [locked, setLocked] = useState(false);
  const request = () => void requestPermission();

  if (!permission?.granted) {
    if (mode === "cameraDemo") {
      return (
        <DemoPhotoStep
          kind={kind}
          target={target}
          onAttached={onAttached}
          {...(onClosed ? { onClosed } : {})}
          {...(titled !== undefined ? { titled } : {})}
          division={division}
          variant="phone"
          extra={<PermissionButtons request={request} primary={false} />}
        />
      );
    }
    return (
      <View style={styles.stack}>
        <Headline kind={kind} titled={titled} />
        <AppText variant="body">The camera is off. Allow it to take the photo.</AppText>
        <PermissionButtons request={request} primary />
      </View>
    );
  }

  const takePhoto = () =>
    run(async () => {
      try {
        const shot = await camera.current?.takePictureAsync({ quality: 0.8 });
        if (!shot) throw new Error("no photo");
        setPhoto({ uri: shot.uri });
      } catch {
        setError(CAMERA_FAILED);
      }
    });

  const usePhoto = () =>
    run(async () => {
      if (!photo || locked) return;
      let resized: string | null = null;
      let out: SelfieOut;
      if (mode === "cameraUpload") {
        const file = await prepareUpload(photo.uri);
        resized = file.uri;
        out = await uploadSelfie(api, kind, target, file);
      } else {
        out = await attachDemoSelfie(api, kind, target);
      }
      setLocked(true);
      void discardPhoto(photo.uri);
      if (resized) void discardPhoto(resized);
      onAttached(out.selfie_id);
    });

  const retake = () => {
    if (photo) void discardPhoto(photo.uri);
    setError(null);
    setPhoto(null);
  };

  const notice = error ? <InlineNotice kind="error">{error}</InlineNotice> : null;

  if (photo) {
    return (
      <View style={styles.stack}>
        <Headline kind={kind} titled={titled} />
        <View style={styles.frame}>
          <TapedPhoto rotation={-2}>
            <Image
              source={{ uri: photo.uri }}
              style={styles.preview}
              accessibilityLabel="The photo you just took"
              accessibilityIgnoresInvertColors
            />
          </TapedPhoto>
        </View>
        {mode === "cameraDemo" ? (
          <>
            <AppText variant="body">Your photo stays on this phone in the demo.</AppText>
            <AppText variant="body" colour="onNavyMuted">
              The demo attaches an invented picture instead.
            </AppText>
          </>
        ) : null}
        {notice}
        <Button
          kind="primary"
          label="Use this photo"
          pendingLabel="Attaching"
          pending={pending}
          disabled={locked}
          onPress={usePhoto}
        />
        <Button kind="secondary" label="Retake" disabled={pending || locked} onPress={retake} />
      </View>
    );
  }

  return (
    <View style={styles.stack}>
      <Headline kind={kind} titled={titled} />
      <View style={styles.viewfinder}>
        <CameraView ref={camera} style={styles.camera} facing="front" />
      </View>
      {notice}
      <Button kind="primary" label="Take photo" pendingLabel="Taking photo" pending={pending} onPress={takePhoto} />
    </View>
  );
}

/** The start or finish photo: a demo photo on web, the live camera on the phone. */
export function SelfieStep(props: Props) {
  if (isWeb()) return <DemoPhotoStep {...props} variant="web" />;
  return <PhoneStep {...props} />;
}

const styles = StyleSheet.create({
  stack: { gap: space.s18 },
  fan: { height: FAN_HEIGHT, alignItems: "center", overflow: "hidden" },
  fanItem: { position: "absolute", top: space.s24 },
  thumb: { backgroundColor: colour.tintLight },
  frame: { alignItems: "center", paddingVertical: space.s12 },
  preview: { width: 240, height: 240, backgroundColor: colour.tintLight },
  viewfinder: { borderRadius: radius.card, overflow: "hidden", aspectRatio: 3 / 4, backgroundColor: colour.navyRaised },
  camera: { flex: 1 },
  attached: { alignItems: "center", gap: space.s18, paddingVertical: space.s12 },
  attachedPhoto: { width: ATTACHED_PHOTO, height: ATTACHED_PHOTO, backgroundColor: colour.tintLight },
  checkDisc: {
    position: "absolute",
    top: -10,
    right: -10,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colour.yellow,
    alignItems: "center",
    justifyContent: "center",
  },
});
