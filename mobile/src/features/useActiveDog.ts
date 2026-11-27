import type { components } from "../api/schema";
import { useSession } from "../session/session";

type DogOut = components["schemas"]["DogOut"];

/** The chosen dog, or the first one when none is stored (or the stored one is gone). */
export function pickActiveDog(dogs: DogOut[], activeDogId: string | null): DogOut | undefined {
  return dogs.find((d) => d.id === activeDogId) ?? dogs[0];
}

export function useActiveDog(dogs: DogOut[] | undefined): DogOut | undefined {
  const { activeDogId } = useSession();
  return dogs ? pickActiveDog(dogs, activeDogId) : undefined;
}
