import { fetchAuthedBlob } from "../api/images.web";

export type ShareOutcome = "shared" | "downloaded" | "cancelled";
export type ShareOptions = { path: string; token: string; filename: string; message: string };

type ShareNavigator = {
  share?(data: { files: File[]; text: string }): Promise<void>;
  canShare?(data: { files: File[] }): boolean;
};

async function pngBlob(path: string, token: string): Promise<Blob> {
  const out = await fetchAuthedBlob(path, token);
  if ("missing" in out) throw new Error(`The image is not available: ${out.missing}`);
  return out.blob;
}

function download(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/** Web: the browser's share sheet with the picture when it can take files, otherwise a download. */
export async function shareImage({ path, token, filename, message }: ShareOptions): Promise<ShareOutcome> {
  const blob = await pngBlob(path, token);
  const file = new File([blob], filename, { type: "image/png" });
  const nav = (globalThis as { navigator?: ShareNavigator }).navigator;
  if (nav?.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], text: message });
      return "shared";
    } catch (e) {
      if ((e as { name?: string } | null)?.name === "AbortError") return "cancelled";
      throw e;
    }
  }
  download(blob, filename);
  return "downloaded";
}

/** Web only: save the picture to the device. */
export async function saveImage(path: string, filename: string, token: string): Promise<void> {
  download(await pngBlob(path, token), filename);
}
