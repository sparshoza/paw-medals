import { problemMessage } from "../src/api/messages";
import { useSession } from "../src/session/session";
import { InlineNotice } from "../src/ui/InlineNotice";
import { Screen } from "../src/ui/Screen";

// The landing page is written in a later task; this keeps the session-ended line visible.
export default function Landing() {
  const { endedReason } = useSession();
  return (
    <Screen ground="navy" title="Paw Medals">
      {endedReason === "expired" ? (
        <InlineNotice kind="info">
          {problemMessage({ type: "session-expired", title: "", status: 401, detail: "" })}
        </InlineNotice>
      ) : null}
    </Screen>
  );
}
