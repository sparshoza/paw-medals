import { View } from "react-native";
import { router } from "expo-router";
import { useDogs } from "../api/queries";
import { useSession } from "../session/session";
import { Button } from "../ui/Button";
import { RadioList } from "../ui/RadioList";
import { Sheet } from "../ui/Sheet";
import { space } from "../ui/tokens";
import { useActiveDog } from "./useActiveDog";

/** Every dog in a radio list; choosing one stores it as the active dog and closes the sheet. */
export function DogSwitcher({ open, onClose }: { open: boolean; onClose(): void }) {
  const dogs = useDogs().data ?? [];
  const active = useActiveDog(dogs);
  const { setActiveDogId } = useSession();
  return (
    <Sheet open={open} onClose={onClose} title="Choose a dog">
      <RadioList
        label="Dogs"
        value={active?.id ?? null}
        options={dogs.map((d) => ({
          value: d.id,
          title: d.name,
          note: `${d.division}${d.senior ? ", senior" : ""}`,
        }))}
        onChange={(id) => {
          setActiveDogId(id);
          onClose();
        }}
      />
      <View style={{ marginTop: space.s12 }}>
        <Button
          kind="text"
          label="Add a dog"
          onPress={() => {
            onClose();
            router.push("/dogs/new");
          }}
        />
      </View>
    </Sheet>
  );
}
