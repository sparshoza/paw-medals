import { config } from "../config";
import { ImageRequestError, missingFor, type AuthedImage, type MissingImage } from "./images.types";

export type { AuthedImage, MissingImage } from "./images.types";

/** The PNG bytes of an API path, fetched with the bearer token. */
export async function fetchAuthedBlob(path: string, token: string): Promise<{ blob: Blob } | { missing: MissingImage }> {
  const res = await fetch(`${config.apiUrl}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (res.ok) return { blob: await res.blob() };
  const body: unknown = await res.json().catch(() => null);
  const type = (body as { type?: unknown } | null)?.type;
  const missing = missingFor(res.status, type);
  if (missing) return { missing };
  throw new ImageRequestError(res.status, type, token);
}

/** Web: fetch with the bearer header and hand back an object URL. Release it with `releaseAuthedImage`. */
export async function loadAuthedImage(path: string, token: string): Promise<AuthedImage> {
  const out = await fetchAuthedBlob(path, token);
  if ("missing" in out) return out;
  return { uri: URL.createObjectURL(out.blob) };
}

export function releaseAuthedImage(uri: string): void {
  URL.revokeObjectURL(uri);
}
