import AsyncStorage from "@react-native-async-storage/async-storage";
import { clearRun, loadRun, resumeHref, saveRun, type RunState } from "./runStore";

const state: RunState = {
  raceSlug: "dog-5k-2026-11-27",
  dogId: "d1",
  startedAt: "2026-11-28T14:00:00.123456+00:00",
  mode: "replay",
  trackId: "good_5k",
  sentCount: 0,
  points: [],
  queued: [],
  acceptedTotal: 0,
  startSelfieDone: false,
};

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("resumeHref", () => {
  it("an open run without the start selfie goes to the start selfie", () => {
    expect(resumeHref("r1", "open", null)).toBe("/runs/r1/selfie?kind=start");
    expect(resumeHref("r1", "open", state)).toBe("/runs/r1/selfie?kind=start");
  });

  it("an open run with the start selfie done goes to the live screen", () => {
    expect(resumeHref("r1", "open", { ...state, startSelfieDone: true })).toBe("/runs/r1/live");
  });

  it("a judged run goes to its result", () => {
    expect(resumeHref("r1", "flagged", null)).toBe("/runs/r1/result");
    expect(resumeHref("r1", "ranked", state)).toBe("/runs/r1/result");
  });
});

describe("run storage", () => {
  it("saves, loads and clears under run:<id>", async () => {
    await saveRun("r1", state);
    expect(JSON.parse((await AsyncStorage.getItem("run:r1"))!)).toEqual(state);
    expect(await loadRun("r1")).toEqual(state);
    await clearRun("r1");
    expect(await loadRun("r1")).toBeNull();
  });

  it("a missing run loads as null", async () => {
    expect(await loadRun("nope")).toBeNull();
  });
});
