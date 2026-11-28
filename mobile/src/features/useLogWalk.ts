import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { problemMessage } from "../api/messages";
import { asProblem, unwrap } from "../api/problem";
import { qk } from "../api/queries";
import type { components } from "../api/schema";
import { useApi } from "../session/session";

type Enrollments = components["schemas"]["EnrollmentSummary"][];

export type LoggedWalk = { sentM: number; credited_m: number; flagged: boolean; newStamps: number };

function stampsFor(list: Enrollments | undefined, dogId: string): number | undefined {
  if (!list) return undefined;
  return list.filter((e) => e.dog_id === dogId).reduce((sum, e) => sum + e.stamps_earned, 0);
}

/**
 * Posts one walk and refreshes the enrollments so stamps and progress catch up. A second call
 * while one is in flight does nothing. A failed post keeps nothing but the message, so the
 * caller can send the same walk again.
 */
export function useLogWalk(dogId: string | undefined) {
  const api = useApi();
  const queryClient = useQueryClient();
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logged, setLogged] = useState<LoggedWalk | null>(null);

  const post = useCallback(
    async (distanceM: number, walkedOn: string, source: "manual" | "tracked") => {
      if (inFlight.current || !dogId) return;
      inFlight.current = true;
      setPending(true);
      setError(null);
      try {
        const before = stampsFor(queryClient.getQueryData<Enrollments>(qk.enrollments()), dogId);
        const out = unwrap(
          await api.POST("/api/v1/walks", {
            body: { dog_id: dogId, distance_m: distanceM, walked_on: walkedOn, source },
          }),
        );
        try {
          await queryClient.invalidateQueries({ queryKey: qk.enrollments() });
        } catch {
          // The walk is saved; the lists catch up the next time they load.
        }
        const after = stampsFor(queryClient.getQueryData<Enrollments>(qk.enrollments()), dogId);
        const newStamps = before !== undefined && after !== undefined ? Math.max(0, after - before) : 0;
        setLogged({ sentM: distanceM, credited_m: out.credited_m, flagged: out.flagged, newStamps });
      } catch (e) {
        setError(problemMessage(asProblem(e)));
      } finally {
        inFlight.current = false;
        setPending(false);
      }
    },
    [api, dogId, queryClient],
  );

  return { post, pending, error, logged };
}
