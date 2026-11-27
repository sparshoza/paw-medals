import { useCallback, useEffect, useState } from "react";
import { useSession } from "../session/session";
import { loadAuthedImage, releaseAuthedImage } from "./images";
import type { MissingImage } from "./images.types";

export type AuthedImageState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; uri: string }
  | { status: "missing"; reason: MissingImage }
  | { status: "error" };

type Settled = { key: string } & Exclude<AuthedImageState, { status: "idle" | "loading" }>;

/**
 * Loads an API image with the session token. The object URL or cache file is freed when the
 * path changes or the screen goes away. `retry` loads it again.
 */
export function useAuthedImage(path: string | null): AuthedImageState & { retry(): void } {
  const token = useSession().session?.token ?? null;
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<Settled | null>(null);
  const key = path && token ? `${attempt}|${path}` : null;

  useEffect(() => {
    if (!path || !token || !key) return;
    let cancelled = false;
    let uri: string | null = null;
    loadAuthedImage(path, token).then(
      (out) => {
        if ("uri" in out) {
          if (cancelled) {
            releaseAuthedImage(out.uri);
            return;
          }
          uri = out.uri;
          setSettled({ key, status: "ready", uri: out.uri });
        } else if (!cancelled) {
          setSettled({ key, status: "missing", reason: out.missing });
        }
      },
      () => {
        if (!cancelled) setSettled({ key, status: "error" });
      },
    );
    return () => {
      cancelled = true;
      if (uri) releaseAuthedImage(uri);
    };
  }, [path, token, key]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  if (!key) return { status: "idle", retry };
  if (!settled || settled.key !== key) return { status: "loading", retry };
  const { key: _key, ...state } = settled;
  void _key;
  return { ...state, retry };
}
