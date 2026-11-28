import { cacheDirectory, deleteAsync, downloadAsync, readAsStringAsync } from "expo-file-system/legacy";
import { config } from "../config";
import { ImageRequestError, missingFor, type AuthedImage } from "./images.types";

export type { AuthedImage, MissingImage } from "./images.types";

let counter = 0;

async function problemType(uri: string): Promise<unknown> {
  try {
    const body: unknown = JSON.parse(await readAsStringAsync(uri));
    return (body as { type?: unknown } | null)?.type;
  } catch {
    return null;
  }
}

/** Native: download with the bearer header into the cache directory. Release the file with `releaseAuthedImage`. */
export async function loadAuthedImage(path: string, token: string): Promise<AuthedImage> {
  counter += 1;
  const target = `${cacheDirectory ?? ""}reward-${Date.now()}-${counter}.png`;
  let res;
  try {
    res = await downloadAsync(`${config.apiUrl}${path}`, target, {
      headers: { Authorization: `Bearer ${token}` },
    });
  } catch (e) {
    await deleteAsync(target, { idempotent: true }).catch(() => {});
    throw e;
  }
  if (res.status >= 200 && res.status < 300) return { uri: res.uri };
  // A failed download still writes the problem body, which names the reason.
  const type = await problemType(res.uri);
  await deleteAsync(res.uri, { idempotent: true }).catch(() => {});
  const missing = missingFor(res.status, type);
  if (missing) return { missing };
  throw new ImageRequestError(res.status, type, token);
}

export function releaseAuthedImage(uri: string): void {
  void deleteAsync(uri, { idempotent: true }).catch(() => {});
}
