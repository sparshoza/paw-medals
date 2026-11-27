import { config } from "../config";
import { missingFor, type AuthedImage, type MissingImage } from "./images.types";

export type { AuthedImage, MissingImage } from "./images.types";

/** The PNG bytes of an API path, fetched with the bearer token. */
export async function fetchAuthedBlob(path: string, token: string): Promise<{ blob: Blob } | { missing: MissingImage }> {
  const res = await fetch(`${config.apiUrl}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (res.ok) return { blob: await res.blob() };
  const body: unknown = await res.json().catch(() => null);
  const missing = missingFor(res.status, (body as { type?: unknown } | null)?.type);
  if (missing) return { missing };
  throw new Error(`Image request failed with status ${res.status}`);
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
