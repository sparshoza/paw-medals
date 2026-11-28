import { useCallback, useRef } from "react";
import { router, type Href } from "expo-router";
import type { components } from "../api/schema";
import { loadRun, resumeHref } from "../run/runStore";

type RunSummary = components["schemas"]["RunSummary"];

/** Opens a run where it left off (start selfie, live screen or result); a double tap opens once. */
export function useResumeRun(): (run: RunSummary) => Promise<void> {
  const busy = useRef(false);
  return useCallback(async (run: RunSummary) => {
    if (busy.current) return;
    busy.current = true;
    try {
      const state = await loadRun(run.id);
      router.push(resumeHref(run.id, run.status, state) as Href);
    } finally {
      busy.current = false;
    }
  }, []);
}
