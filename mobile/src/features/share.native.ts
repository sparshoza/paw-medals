import { isAvailableAsync, shareAsync } from "expo-sharing";
import { loadAuthedImage, releaseAuthedImage } from "../api/images.native";
import type { ShareOptions, ShareOutcome } from "./share.web";

export type { ShareOptions, ShareOutcome } from "./share.web";

/** Native: cache the picture, then open the system share sheet on the file. */
export async function shareImage({ path, token, message }: ShareOptions): Promise<ShareOutcome> {
  const out = await loadAuthedImage(path, token);
  if ("missing" in out) throw new Error(`The image is not available: ${out.missing}`);
  try {
    if (!(await isAvailableAsync())) throw new Error("Sharing is not available on this device.");
    await shareAsync(out.uri, { mimeType: "image/png", UTI: "public.png", dialogTitle: message });
    return "shared";
  } finally {
    releaseAuthedImage(out.uri);
  }
}

/** Saving is a web button; the phone's share sheet already offers Save Image. */
export async function saveImage(): Promise<void> {}
