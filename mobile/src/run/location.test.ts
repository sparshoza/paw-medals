import * as Location from "expo-location";
import { requestLocation, watchFixes } from "./location";

const mocked = Location as jest.Mocked<typeof Location>;

describe("requestLocation", () => {
  it("maps the permission status", async () => {
    mocked.requestForegroundPermissionsAsync.mockResolvedValueOnce({ status: "granted" } as never);
    expect(await requestLocation()).toBe("granted");
    mocked.requestForegroundPermissionsAsync.mockResolvedValueOnce({ status: "denied" } as never);
    expect(await requestLocation()).toBe("denied");
  });
});

describe("watchFixes", () => {
  it("watches at highest accuracy every 3 s with no distance filter and maps each fix", async () => {
    const remove = jest.fn();
    mocked.watchPositionAsync.mockResolvedValueOnce({ remove } as never);
    const onFix = jest.fn();
    const stop = await watchFixes(onFix);
    const [options, callback] = mocked.watchPositionAsync.mock.calls.at(-1)!;
    expect(options).toEqual({ accuracy: Location.Accuracy.Highest, timeInterval: 3000, distanceInterval: 0 });
    callback({ timestamp: 1000, coords: { latitude: 51.5, longitude: -0.12, accuracy: 7 } } as never);
    callback({ timestamp: 4000, coords: { latitude: 51.6, longitude: -0.13, accuracy: null } } as never);
    expect(onFix.mock.calls).toEqual([
      [{ t: 1000, lat: 51.5, lon: -0.12, accuracy: 7 }],
      [{ t: 4000, lat: 51.6, lon: -0.13, accuracy: null }],
    ]);
    stop();
    expect(remove).toHaveBeenCalled();
  });
});
