import type { components } from "../src/api/schema";
import type { StoredSession } from "../src/session/types";

type Schemas = components["schemas"];

export const biscuit: Schemas["DogOut"] = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Biscuit",
  breed: "Mixed breed",
  weight_lb: 30,
  birthdate: "2022-03-14",
  division: "medium",
  senior: false,
};

export const pretzel: Schemas["DogOut"] = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "Pretzel",
  breed: "Dachshund",
  weight_lb: 20,
  birthdate: "2017-05-02",
  division: "small",
  senior: true,
};

/** A row of `GET /enrollments`. The detail endpoint returns no id, dog_id or title. */
export const personaEnrollment: Schemas["EnrollmentSummary"] = {
  id: "33333333-3333-4333-8333-333333333333",
  dog_id: biscuit.id,
  challenge_slug: "miles-100",
  title: "100 Mile Challenge",
  progress_m: 100423,
  goal_m: 160934,
  stamps_earned: 6,
  stamps_total: 10,
  finished_at: null,
};

/** The body of `GET /enrollments/{id}` for the same enrollment. */
export const personaEnrollmentDetail: Schemas["EnrollmentOut"] = {
  progress_m: personaEnrollment.progress_m,
  goal_m: personaEnrollment.goal_m,
  stamps_earned: personaEnrollment.stamps_earned,
  stamps_total: personaEnrollment.stamps_total,
  finished_at: personaEnrollment.finished_at,
};

export const openRace: Schemas["RaceOut"] = {
  slug: "dog-5k-2026-11-27",
  title: "Dog 5K, Nov 27 to Dec 3",
  distance_m: 5000,
  window_start: "2026-11-27T05:00:00Z",
  window_end: "2026-12-04T05:00:00Z",
  medal_name: "November 5K Medal",
};

export const session: StoredSession = {
  token: "test-token",
  expiresAt: "2026-11-28T12:00:00Z",
  personaDogId: biscuit.id,
  personaEnrollmentId: personaEnrollment.id,
};
