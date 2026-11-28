import { config } from "../src/config";
import { AppProviders } from "../src/session/providers";
import { AppShell } from "../src/ui/AppShell";

export default function RootLayout() {
  return (
    <AppProviders baseUrl={config.apiUrl}>
      <AppShell />
    </AppProviders>
  );
}
