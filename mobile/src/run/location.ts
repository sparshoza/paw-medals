import * as Location from "expo-location";
import type { Fix } from "./gps";

export async function requestLocation(): Promise<"granted" | "denied"> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  return status === "granted" ? "granted" : "denied";
}

/**
 * Foreground fixes at the highest accuracy. `distanceInterval: 0` keeps fixes coming while the
 * dog stands still (a distance filter would leave gaps the server flags). Returns a stop function.
 */
export async function watchFixes(onFix: (f: Fix) => void): Promise<() => void> {
  const sub = await Location.watchPositionAsync(
    { accuracy: Location.Accuracy.Highest, timeInterval: 3000, distanceInterval: 0 },
    (loc) =>
      onFix({
        t: loc.timestamp,
        lat: loc.coords.latitude,
        lon: loc.coords.longitude,
        accuracy: loc.coords.accuracy ?? null,
      }),
  );
  return () => sub.remove();
}
