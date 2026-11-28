import { Camera } from "expo-camera";
import { deleteAsync } from "expo-file-system/legacy";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import type { Api } from "../api/client";
import { unwrap } from "../api/problem";
import type { components } from "../api/schema";

export type SelfieKind = "start" | "finish";
export type SelfieTarget = { runId: string } | { enrollmentId: string };
export type SelfieOut = components["schemas"]["SelfieOut"];
export type UploadFile = { uri: string; type: "image/jpeg"; name: string };

export async function requestCamera(): Promise<"granted" | "denied"> {
  const { status } = await Camera.requestCameraPermissionsAsync();
  return status === "granted" ? "granted" : "denied";
}

/** The web path and the dev toggle replay a recorded track; real GPS is native only. */
export function runMode(web: boolean, devReplay: boolean): "gps" | "replay" {
  return web || devReplay ? "replay" : "gps";
}

/**
 * Web has no live camera, and the hosted demo never uploads a visitor's photo: both attach a
 * canned demo photo. Only a non-demo native build uploads what the camera took.
 */
export function selfieMode(web: boolean, demoMode: boolean): "demo" | "cameraDemo" | "cameraUpload" {
  if (web) return "demo";
  return demoMode ? "cameraDemo" : "cameraUpload";
}

const MAX_SIDE = 1600;

/** Resize to at most 1600 px on the long side and re-encode as JPEG at quality 0.7 (under the 2 MB cap). */
export async function prepareUpload(uri: string): Promise<UploadFile> {
  const source = await ImageManipulator.manipulate(uri).renderAsync();
  let image = source;
  if (Math.max(source.width, source.height) > MAX_SIDE) {
    const size = source.width >= source.height ? { width: MAX_SIDE } : { height: MAX_SIDE };
    image = await ImageManipulator.manipulate(source).resize(size).renderAsync();
  }
  const out = await image.saveAsync({ compress: 0.7, format: SaveFormat.JPEG });
  return { uri: out.uri, type: "image/jpeg", name: "selfie.jpg" };
}

/** Attaches one of the server's canned demo photos to a run or a challenge. */
export async function attachDemoSelfie(api: Api, kind: SelfieKind, target: SelfieTarget): Promise<SelfieOut> {
  const body = "runId" in target ? { run_id: target.runId } : { enrollment_id: target.enrollmentId };
  return unwrap(await api.POST("/api/v1/demo/selfies", { params: { query: { kind } }, body }));
}

/**
 * Posts the photo as multipart field `file`. The shared client only speaks JSON, so each call
 * brings its own body serializer; on native, FormData takes a { uri, type, name } part.
 */
export async function uploadSelfie(
  api: Api,
  kind: SelfieKind,
  target: SelfieTarget,
  file: UploadFile,
): Promise<SelfieOut> {
  const serialize = () => {
    const form = new FormData();
    form.append("file", file as unknown as Blob);
    return form;
  };
  if ("runId" in target) {
    return unwrap(
      await api.POST("/api/v1/runs/{run_id}/selfies", {
        params: { path: { run_id: target.runId }, query: { kind } },
        body: { file: "" },
        bodySerializer: serialize,
      }),
    );
  }
  return unwrap(
    await api.POST("/api/v1/enrollments/{enrollment_id}/selfies", {
      params: { path: { enrollment_id: target.enrollmentId } },
      body: { file: "" },
      bodySerializer: serialize,
    }),
  );
}

/** Removes a photo the camera or the resizer left in the cache; a missing file is fine. */
export async function discardPhoto(uri: string): Promise<void> {
  try {
    await deleteAsync(uri, { idempotent: true });
  } catch {
    // Nothing useful to do: the system clears the cache.
  }
}
