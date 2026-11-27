import { useRef, useState, type ReactNode } from "react";
import { Image, Linking, StyleSheet, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { problemMessage } from "../api/messages";
import { asProblem } from "../api/problem";
import { TapedPhoto } from "../art/TapedPhoto";
import { config } from "../config";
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

type Props = {
  kind: SelfieKind;
  target: SelfieTarget;
  /** Called with the new selfie id: on Continue for the demo photo, straight after upload on the phone. */
  onAttached(selfieId: string): void;
  /** The run or challenge is already over (409 no-active-session). */
  onClosed?(): void;
};

type Photo = { uri: string };

const DEMO_PHOTOS = [
  require("../../assets/demo-selfies/walk-1.png"),
  require("../../assets/demo-selfies/walk-2.png"),
  require("../../assets/demo-selfies/walk-3.png"),
  require("../../assets/demo-selfies/walk-4.png"),
] as number[];
const FAN_TILT = [-8, -3, 3, 8];

const HEADLINE: Record<SelfieKind, string> = {
  start: "A photo of you two at the start line",
  finish: "And one at the finish. This one gets framed.",
};
const UNREACHABLE = "Could not reach the server. Check the connection and try again.";
const CAMERA_FAILED = "The camera could not take the photo. Try again.";

function DemoFan() {
  return (
    <View style={styles.fan} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {DEMO_PHOTOS.map((source, i) => (
        <View key={i} style={[styles.fanItem, { left: `${i * 22}%`, zIndex: i }]}>
          <TapedPhoto rotation={FAN_TILT[i] ?? 0} tapes={1}>
            <Image testID="demo-photo" source={source} style={styles.thumb} accessibilityIgnoresInvertColors />
          </TapedPhoto>
        </View>
      ))}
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

function Headline({ kind }: { kind: SelfieKind }) {
  return (
    <AppText variant="h3" role="heading" level={2}>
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
      <Headline kind={kind} />
      {attached ? (
        <View style={styles.attached} accessibilityLiveRegion="polite">
          <View style={styles.checkDisc}>
            <Check size={28} colour={colour.navy} />
          </View>
          <AppText variant="bodyStrong">Demo photo attached</AppText>
        </View>
      ) : (
        <DemoFan />
      )}
      <AppText variant="body" colour="onNavyMuted">
        {variant === "web"
          ? "On the phone app this step opens the live camera. The demo attaches an invented picture instead, never yours."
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
function PhoneStep({ kind, target, onAttached, onClosed }: Props) {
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
          variant="phone"
          extra={<PermissionButtons request={request} primary={false} />}
        />
      );
    }
    return (
      <View style={styles.stack}>
        <Headline kind={kind} />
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
        <Headline kind={kind} />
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
      <Headline kind={kind} />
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
  fan: { height: 190 },
  fanItem: { position: "absolute", top: space.s12, width: "34%" },
  thumb: { width: "100%", aspectRatio: 1, backgroundColor: colour.tintLight },
  frame: { alignItems: "center", paddingVertical: space.s12 },
  preview: { width: 240, height: 240, backgroundColor: colour.tintLight },
  viewfinder: { borderRadius: radius.card, overflow: "hidden", aspectRatio: 3 / 4, backgroundColor: colour.navyRaised },
  camera: { flex: 1 },
  attached: { alignItems: "center", gap: space.s12, paddingVertical: space.s24 },
  checkDisc: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colour.white,
    alignItems: "center",
    justifyContent: "center",
  },
});
