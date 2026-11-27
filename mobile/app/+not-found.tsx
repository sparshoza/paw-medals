import { router } from "expo-router";
import { problemMessage } from "../src/api/messages";
import { AppText } from "../src/ui/AppText";
import { Button } from "../src/ui/Button";
import { Screen } from "../src/ui/Screen";

export default function NotFound() {
  return (
    <Screen ground="light" title="Page not found">
      <AppText variant="body">
        {problemMessage({ type: "not-found", title: "", status: 404, detail: "" })}
      </AppText>
      <Button kind="primary" label="Back to the start" onPress={() => router.replace("/")} />
    </Screen>
  );
}
