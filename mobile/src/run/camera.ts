import { Camera } from "expo-camera";

export async function requestCamera(): Promise<"granted" | "denied"> {
  const { status } = await Camera.requestCameraPermissionsAsync();
  return status === "granted" ? "granted" : "denied";
}

/** The web path and the dev toggle replay a recorded track; real GPS is native only. */
export function runMode(web: boolean, devReplay: boolean): "gps" | "replay" {
  return web || devReplay ? "replay" : "gps";
}
