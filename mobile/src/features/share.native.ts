import { isAvailableAsync, shareAsync } from "expo-sharing";
import { loadAuthedImage, releaseAuthedImage } from "../api/images.native";
import type { ShareOptions, ShareOutcome } from "./share.web";

export type { ShareOptions, ShareOutcome } from "./share.web";

/** Native: cache the picture, then open the system share sheet on the file. */
export async function shareImage({ path, token, message, uri }: ShareOptions): Promise<ShareOutcome> {
  // A loaded copy belongs to the screen that shows it, so it is shared as is and never deleted here.
  const out = uri ? { uri } : await loadAuthedImage(path, token);
  if ("missing" in out) throw new Error(`The image is not available: ${out.missing}`);
  try {
    if (!(await isAvailableAsync())) throw new Error("Sharing is not available on this device.");
    // expo-sharing shares the file only. `dialogTitle` is Android's chooser title; iOS has no way
    // to attach the message text to a file share, so the message does not travel there.
    await shareAsync(out.uri, { mimeType: "image/png", UTI: "public.png", dialogTitle: message });
    return "shared";
  } finally {
    if (!uri) releaseAuthedImage(out.uri);
  }
}

/** Saving is a web button; the phone's share sheet already offers Save Image. */
export async function saveImage(): Promise<void> {}
