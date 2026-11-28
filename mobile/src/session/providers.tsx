import { useEffect, useRef, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { BricolageGrotesque_700Bold } from "@expo-google-fonts/bricolage-grotesque/700Bold";
import { Caveat_700Bold } from "@expo-google-fonts/caveat/700Bold";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { useFonts } from "expo-font";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { SessionProvider, useSession } from "./session";
import type { StoredSession } from "./types";

type Props = {
  children: ReactNode;
  baseUrl?: string;
  fetch?: typeof fetch;
  initialSession?: StoredSession | null;
  initialActiveDogId?: string | null;
  /** Tests: no retries (a failed request settles at once) and no cache timers left running. */
  quiet?: boolean;
};

/** A new sandbox or an ended session must never show the previous visitor's cached data. */
function CacheScope() {
  const client = useQueryClient();
  const token = useSession().session?.token ?? null;
  const last = useRef(token);
  useEffect(() => {
    if (last.current !== token) {
      last.current = token;
      client.clear();
    }
  }, [token, client]);
  return null;
}

/** Fonts, safe area, query client, session and API, in the order the screens need them. */
export function AppProviders({ children, quiet = false, ...session }: Props) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { staleTime: 15_000, ...(quiet ? { retry: false, gcTime: 0 } : {}) },
        },
      }),
  );
  const [fontsLoaded, fontError] = useFonts({
    BricolageGrotesque_700Bold,
    Caveat_700Bold,
    Inter_400Regular,
    Inter_600SemiBold,
  });
  // A font that fails to load falls back to the system face; the app still has to open.
  if (!fontsLoaded && !fontError) return null;
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={client}>
        <SessionProvider {...session}>
          <CacheScope />
          {children}
        </SessionProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
