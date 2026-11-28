import { router, useLocalSearchParams } from "expo-router";
import { useDogs } from "../../../src/api/queries";
import { problemMessage } from "../../../src/api/messages";
import { DogForm } from "../../../src/features/DogForm";
import { InlineNotice } from "../../../src/ui/InlineNotice";
import { PlaceholderBlock } from "../../../src/ui/PlaceholderBlock";
import { QueryState } from "../../../src/ui/QueryState";
import { ROUTE_TITLES } from "../../../src/ui/routeTitles";
import { Screen } from "../../../src/ui/Screen";

export default function EditDog() {
  const { dogId } = useLocalSearchParams<{ dogId: string }>();
  const dogs = useDogs();
  const dog = dogs.data?.find((d) => d.id === dogId);
  return (
    <Screen ground="light" title={ROUTE_TITLES["/dogs/[dogId]/edit"]}>
      <QueryState query={dogs} ground="light" placeholder={<PlaceholderBlock height={240} />}>
        {dog ? (
          <DogForm
            initial={dog}
            onSaved={() => {
              if (router.canGoBack()) router.back();
              else router.replace("/dog");
            }}
          />
        ) : (
          <InlineNotice
            kind="error"
            action={{ label: "Back to your dogs", onPress: () => router.replace("/dog") }}
          >
            {problemMessage({ type: "not-found", title: "", status: 404, detail: "" })}
          </InlineNotice>
        )}
      </QueryState>
    </Screen>
  );
}
