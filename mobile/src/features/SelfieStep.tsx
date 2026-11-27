import { useRef, useState } from "react";
import { Image, Linking, StyleSheet, View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { problemMessage } from "../api/messages";
import { asProblem } from "../api/problem";
import { TapedPhoto } from "../art/TapedPhoto";
import { config } from "../config";
import { isWeb } from "../platform";
import {
  attachDemoSelfie,
  prepareUpload,
  selfieMode,
  uploadSelfie,
  type SelfieKind,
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

/** The start or finish photo: a demo photo on web and in the hosted demo, the live camera otherwise. */
export function SelfieStep({ kind, target, onAttached, onClosed }: Props) {
  const api = useApi();
  const mode = selfieMode(isWeb(), config.demoMode);
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const busy = useRef(false);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [attached, setAttached] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function fail(e: unknown) {
    const problem = asProblem(e);
    if (problem.type === "network") setError(UNREACHABLE);
    else setError(problemMessage(problem, "selfie"));
    if (problem.type === "no-active-session") onClosed?.();
  }

  async function run(work: () => Promise<void>) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      fail(e);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const useDemoPhoto = () =>
    run(async () => {
      const out = await attachDemoSelfie(api, kind, target);
      setAttached(out.selfie_id);
    });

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
      if (!photo) return;
      const out =
        mode === "cameraUpload"
          ? await uploadSelfie(api, kind, target, await prepareUpload(photo.uri))
          : await attachDemoSelfie(api, kind, target);
      onAttached(out.selfie_id);
    });

  const notice = error ? <InlineNotice kind="error">{error}</InlineNotice> : null;

  if (mode === "demo") {
    return (
      <View style={styles.stack}>
        <AppText variant="h3" role="heading" level={2}>
          {HEADLINE[kind]}
        </AppText>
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
          On the phone app this step opens the live camera. The demo attaches an invented picture instead, never
          yours.
        </AppText>
        {notice}
        {attached ? (
          <Button kind="primary" label="Continue" onPress={() => onAttached(attached)} />
        ) : (
          <Button
            kind="primary"
            label="Use a demo photo"
            pendingLabel="Attaching"
            pending={pending}
            onPress={useDemoPhoto}
          />
        )}
      </View>
    );
  }

  if (photo) {
    return (
      <View style={styles.stack}>
        <AppText variant="h3" role="heading" level={2}>
          {HEADLINE[kind]}
        </AppText>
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
          onPress={usePhoto}
        />
        <Button
          kind="secondary"
          label="Retake"
          disabled={pending}
          onPress={() => {
            setError(null);
            setPhoto(null);
          }}
        />
      </View>
    );
  }

  return (
    <View style={styles.stack}>
      <AppText variant="h3" role="heading" level={2}>
        {HEADLINE[kind]}
      </AppText>
      {permission?.granted ? (
        <>
          <View style={styles.viewfinder}>
            <CameraView ref={camera} style={styles.camera} facing="front" />
          </View>
          {notice}
          <Button kind="primary" label="Take photo" pendingLabel="Taking photo" pending={pending} onPress={takePhoto} />
        </>
      ) : (
        <>
          <AppText variant="body">The camera is off. Allow it to take the photo.</AppText>
          <Button kind="primary" label="Allow the camera" onPress={() => void requestPermission()} />
          <Button kind="secondary" label="Open settings" onPress={() => void Linking.openSettings()} />
        </>
      )}
    </View>
  );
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
