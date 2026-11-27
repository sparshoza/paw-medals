import { keepActsNested as mockKeepActsNested } from "./actOrder";
import { assertNoUnmatchedCalls } from "./fakeApi";

afterEach(() => {
  assertNoUnmatchedCalls();
});

jest.mock("expo-font", () => ({
  ...jest.requireActual("expo-font"),
  useFonts: () => [true, null],
  isLoaded: () => true,
  loadAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

jest.mock("react-native-reanimated", () => require("react-native-reanimated/mock"));

jest.mock("expo-location", () => ({
  requestForegroundPermissionsAsync: jest.fn().mockResolvedValue({ status: "granted" }),
  getForegroundPermissionsAsync: jest.fn().mockResolvedValue({ status: "granted" }),
  watchPositionAsync: jest.fn().mockResolvedValue({ remove: jest.fn() }),
  getCurrentPositionAsync: jest.fn().mockResolvedValue({
    coords: { latitude: 0, longitude: 0, accuracy: 5 },
    timestamp: 0,
  }),
  Accuracy: { Balanced: 3, High: 4, Highest: 5, BestForNavigation: 6 },
}));

jest.mock("expo-camera", () => ({
  CameraView: "CameraView",
  useCameraPermissions: () => [{ granted: true }, jest.fn()],
  Camera: {
    requestCameraPermissionsAsync: jest.fn().mockResolvedValue({ status: "granted" }),
    getCameraPermissionsAsync: jest.fn().mockResolvedValue({ status: "granted" }),
  },
}));

jest.mock("expo-keep-awake", () => ({
  activateKeepAwakeAsync: jest.fn().mockResolvedValue(undefined),
  deactivateKeepAwake: jest.fn().mockResolvedValue(undefined),
  useKeepAwake: jest.fn(),
}));

jest.mock("expo-sharing", () => ({
  isAvailableAsync: jest.fn().mockResolvedValue(true),
  shareAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("expo-file-system", () => ({
  cacheDirectory: "file:///cache/",
  documentDirectory: "file:///docs/",
  writeAsStringAsync: jest.fn().mockResolvedValue(undefined),
  readAsStringAsync: jest.fn().mockResolvedValue(""),
  deleteAsync: jest.fn().mockResolvedValue(undefined),
}));

jest.mock("expo-image-manipulator", () => ({
  ImageManipulator: { manipulate: jest.fn() },
  SaveFormat: { JPEG: "jpeg", PNG: "png" },
}));

jest.mock("expo-file-system/legacy", () => ({
  deleteAsync: jest.fn().mockResolvedValue(undefined),
}));

// Every event helper starts its act synchronously, so presses fired together share one frame but
// settle in reverse order. See actOrder.ts.
jest.mock("@testing-library/react-native", () => {
  const actual = jest.requireActual<typeof import("@testing-library/react-native")>(
    "@testing-library/react-native",
  );
  const wrap = <F extends (...args: never[]) => unknown>(fn: F): F =>
    ((...args: Parameters<F>) => mockKeepActsNested(() => fn(...args))) as F;
  const fireEvent = wrap(actual.fireEvent) as typeof actual.fireEvent;
  for (const [name, fn] of Object.entries(actual.fireEvent)) {
    if (typeof fn === "function") {
      (fireEvent as unknown as Record<string, unknown>)[name] = wrap(fn as never);
    }
  }
  // Copy descriptors, not values: `screen` is a live getter that spreading would freeze.
  const { fireEvent: _original, ...descriptors } = Object.getOwnPropertyDescriptors(actual);
  void _original;
  return Object.defineProperties({ fireEvent }, descriptors);
});
