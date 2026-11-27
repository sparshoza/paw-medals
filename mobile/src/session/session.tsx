import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createApi, type Api } from "../api/client";
import { unwrap } from "../api/problem";
import { config } from "../config";
import { startOverAt } from "./startOver";
import { getJSON, removeKey, removeKeysWithPrefix, setJSON } from "./storage";
import type { StoredSession } from "./types";

export type SessionApi = {
  session: StoredSession | null;
  /** False until storage has been read; guards must wait for it. */
  ready: boolean;
  start(): Promise<StoredSession>;
  end(reason?: "expired"): void;
  endedReason: "expired" | null;
  activeDogId: string | null;
  /** A null clears the stored choice (no dogs left). */
  setActiveDogId(id: string | null): void;
};

type Props = {
  children: ReactNode;
  baseUrl?: string;
  fetch?: typeof fetch;
  /** Skips the storage read: the session is known up front (tests, previews). */
  initialSession?: StoredSession | null;
  initialActiveDogId?: string | null;
};

const SessionContext = createContext<SessionApi | null>(null);
const ApiContext = createContext<Api | null>(null);

function expired(s: StoredSession): boolean {
  const at = Date.parse(s.expiresAt);
  return Number.isNaN(at) || at <= Date.now();
}

export function SessionProvider({
  children,
  baseUrl = config.apiUrl,
  fetch: fetchImpl,
  initialSession,
  initialActiveDogId = null,
}: Props) {
  const injected = initialSession !== undefined;
  const [session, setSession] = useState<StoredSession | null>(injected ? initialSession : null);
  const [activeDogId, setActiveDog] = useState<string | null>(initialActiveDogId);
  const [ready, setReady] = useState(injected);
  const [endedReason, setEndedReason] = useState<"expired" | null>(null);
  // The API reads the token through a ref so it never needs rebuilding when the session changes.
  const tokenRef = useRef<string | null>(session?.token ?? null);
  useEffect(() => {
    tokenRef.current = session?.token ?? null;
  }, [session]);

  useEffect(() => {
    if (injected) return;
    let cancelled = false;
    void (async () => {
      const stored = await getJSON<StoredSession>("session");
      let next: StoredSession | null = null;
      if (stored && typeof stored.token === "string" && !expired(stored)) {
        next = stored;
      } else if (stored) {
        await removeKey("session").catch(() => {});
      }
      const dog = next ? await getJSON<string>("activeDog") : null;
      if (cancelled) return;
      // Child queries run their effects before this provider's sync effect, so the token must be
      // in place before they are enabled or the first requests of a reload go out without it.
      tokenRef.current = next?.token ?? null;
      setSession(next);
      setActiveDog(dog);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [injected]);

  const end = useCallback((reason?: "expired") => {
    tokenRef.current = null;
    setSession(null);
    setActiveDog(null);
    setEndedReason(reason ?? null);
    void Promise.all([removeKey("session"), removeKey("activeDog"), removeKeysWithPrefix("run:")]).catch(() => {
      // Storage that cannot be cleared must not surface as an unhandled rejection.
    });
    startOverAt("/");
  }, []);

  // Read when a request is made, never during render.
  const getToken = useCallback(() => tokenRef.current, []);

  const api = useMemo(
    () =>
      // eslint-disable-next-line react-hooks/refs -- getToken only reads the ref when a request is sent
      createApi({
        baseUrl,
        getToken,
        // A late 401 from a request sent with an old token must not end a newer session.
        onSessionEnded: (usedToken) => {
          if (usedToken === tokenRef.current) end("expired");
        },
        ...(fetchImpl ? { fetch: fetchImpl } : {}),
      }),
    [baseUrl, fetchImpl, end, getToken],
  );

  const start = useCallback(async () => {
    const out = unwrap(await api.POST("/api/v1/sessions"));
    const next: StoredSession = {
      token: out.token,
      expiresAt: out.expires_at,
      personaDogId: out.persona_dog_id,
      personaEnrollmentId: out.persona_enrollment_id,
    };
    // Persist first, then swap the in-memory token, so a failed write never leaves them apart.
    await removeKeysWithPrefix("run:");
    await setJSON("session", next);
    if (next.personaDogId) await setJSON("activeDog", next.personaDogId);
    else await removeKey("activeDog");
    tokenRef.current = next.token;
    setSession(next);
    setActiveDog(next.personaDogId);
    setEndedReason(null);
    setReady(true);
    return next;
  }, [api]);

  const setActiveDogId = useCallback((id: string | null) => {
    setActiveDog(id);
    (id === null ? removeKey("activeDog") : setJSON("activeDog", id)).catch(() => {
      // The choice still holds in memory; a failed write only means it is not kept after a reload.
    });
  }, []);

  const value = useMemo<SessionApi>(
    () => ({ session, ready, start, end, endedReason, activeDogId, setActiveDogId }),
    [session, ready, start, end, endedReason, activeDogId, setActiveDogId],
  );

  return (
    <SessionContext.Provider value={value}>
      <ApiContext.Provider value={api}>{children}</ApiContext.Provider>
    </SessionContext.Provider>
  );
}

export function useSession(): SessionApi {
  const v = useContext(SessionContext);
  if (!v) throw new Error("useSession needs a SessionProvider");
  return v;
}

export function useApi(): Api {
  const v = useContext(ApiContext);
  if (!v) throw new Error("useApi needs a SessionProvider");
  return v;
}
