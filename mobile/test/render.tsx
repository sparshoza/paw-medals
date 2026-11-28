import type { ComponentType } from "react";
import { renderRouter } from "expo-router/testing-library";
import { AppShell } from "../src/ui/AppShell";
import { AppProviders } from "../src/session/providers";
import type { StoredSession } from "../src/session/types";
import { fakeApi } from "./fakeApi";

type Options = {
  initialUrl: string;
  api?: ReturnType<typeof fakeApi>;
  /** Omit to load from AsyncStorage like a real start; pass null or a value to inject it. */
  session?: StoredSession | null;
  activeDogId?: string;
};

/**
 * Renders the real app shell (query client with retries off, session, API, fonts, guard, frame)
 * around the given route components, using expo-router's testing-library helper.
 * Keys are route files without extension, for example "index", "(tabs)/_layout", "(tabs)/home".
 */
export async function renderScreen(routes: Record<string, ComponentType>, opts: Options) {
  const api = opts.api ?? fakeApi({});
  const Root = () => (
    <AppProviders
      baseUrl="http://api.test"
      fetch={api.fetch}
      quiet
      {...(opts.session !== undefined ? { initialSession: opts.session } : {})}
      {...(opts.activeDogId !== undefined ? { initialActiveDogId: opts.activeDogId } : {})}
    >
      <AppShell />
    </AppProviders>
  );
  return renderRouter({ _layout: Root, ...routes }, { initialUrl: opts.initialUrl });
}
