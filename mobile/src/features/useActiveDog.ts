import { useEffect } from "react";
import type { components } from "../api/schema";
import { useSession } from "../session/session";

type DogOut = components["schemas"]["DogOut"];

/** The chosen dog, or the first one when none is stored (or the stored one is gone). */
export function pickActiveDog(dogs: DogOut[], activeDogId: string | null): DogOut | undefined {
  return dogs.find((d) => d.id === activeDogId) ?? dogs[0];
}

/**
 * The only sanctioned reader of the active dog: screens must not read `session.activeDogId`
 * directly. Once dogs have loaded, a stored id that is no longer in the list is repaired
 * (set to the fallback dog, or cleared when there are no dogs) so state and storage agree.
 */
export function useActiveDog(dogs: DogOut[] | undefined): DogOut | undefined {
  const { activeDogId, setActiveDogId } = useSession();
  const dog = dogs ? pickActiveDog(dogs, activeDogId) : undefined;
  const repairTo = dogs && (dog?.id ?? null) !== activeDogId ? (dog?.id ?? null) : undefined;
  useEffect(() => {
    if (repairTo !== undefined) setActiveDogId(repairTo);
  }, [repairTo, setActiveDogId]);
  return dog;
}
