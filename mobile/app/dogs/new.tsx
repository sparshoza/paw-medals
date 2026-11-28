import { router } from "expo-router";
import { DogForm } from "../../src/features/DogForm";
import { useSession } from "../../src/session/session";
import { ROUTE_TITLES } from "../../src/ui/routeTitles";
import { Screen } from "../../src/ui/Screen";

export default function NewDog() {
  const { setActiveDogId } = useSession();
  return (
    <Screen ground="light" title={ROUTE_TITLES["/dogs/new"]}>
      <DogForm
        onSaved={(dog) => {
          setActiveDogId(dog.id);
          if (router.canGoBack()) router.back();
          else router.replace("/dog");
        }}
      />
    </Screen>
  );
}
