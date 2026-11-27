import type { GeoPoint } from "../domain/geo";
import gap from "../data/tracks/gap.json";
import good5k from "../data/tracks/good_5k.json";
import short from "../data/tracks/short.json";
import sparse from "../data/tracks/sparse.json";
import teleport from "../data/tracks/teleport.json";
import tooFast from "../data/tracks/too_fast.json";

export type TrackId = "good_5k" | "teleport" | "too_fast" | "gap" | "short" | "sparse";

export type Track = { title: string; note: string; points: GeoPoint[] };

/** The six synthetic fixture tracks (brief 4.12). Notes say what the server should answer. */
export const TRACKS: Record<TrackId, Track> = {
  good_5k: {
    title: "An honest 5K",
    note: "33:44 for 5.05 km. The server should rank it.",
    points: good5k.points,
  },
  teleport: {
    title: "Skip ahead 140 m in four seconds",
    note: "The server should hold it: the track jumps further in a few seconds than anyone can run.",
    points: teleport.points,
  },
  too_fast: {
    title: "Ride a bike",
    note: "The server should hold it: the average speed is faster than a dog can keep up over 5K.",
    points: tooFast.points,
  },
  gap: {
    title: "Phone off for 90 seconds",
    note: "The server should hold it: there is more than a minute with no GPS points.",
    points: gap.points,
  },
  short: {
    title: "Stop at 3 km",
    note: "The server should hold it: the track covers less than the full 5 km.",
    points: short.points,
  },
  sparse: {
    title: "Only a point every 40 seconds",
    note: "The server should hold it: there are too few GPS points to check the route.",
    points: sparse.points,
  },
};
