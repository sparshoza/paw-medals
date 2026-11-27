import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { SelfieStep } from "./SelfieStep";
import { isWeb } from "../platform";
import { discardPhoto, prepareUpload } from "../run/camera";
import { fakeApi, problemResponse } from "../../test/fakeApi";
import { session } from "../../test/fixtures";
import { renderScreen } from "../../test/render";

let mockDemo = true;
jest.mock("../config", () => ({
  config: new Proxy({}, { get: (_t, k) => (k === "demoMode" ? mockDemo : "") }),
}));
jest.mock("../platform", () => ({ isWeb: jest.fn() }));
jest.mock("../run/camera", () => ({
  ...jest.requireActual("../run/camera"),
  prepareUpload: jest.fn(),
  discardPhoto: jest.fn(),
}));

const mockTake = jest.fn();
let mockGranted = true;
jest.mock("expo-camera", () => {
  const React = jest.requireActual<typeof import("react")>("react");
  const CameraView = React.forwardRef(function CameraView(_p: object, ref: React.Ref<unknown>) {
    React.useImperativeHandle(ref, () => ({ takePictureAsync: mockTake }));
    return React.createElement("CameraView");
  });
  return {
    CameraView,
    useCameraPermissions: () => [{ granted: mockGranted }, jest.fn()],
    Camera: { requestCameraPermissionsAsync: jest.fn().mockResolvedValue({ status: "granted" }) },
  };
});

const live = { ...session, expiresAt: "2099-01-01T00:00:00Z" };
const RUN = "55555555-5555-4555-8555-555555555555";
const SELFIE = { selfie_id: "66666666-6666-4666-8666-666666666666", taken_at: "2026-11-28T14:00:00Z" };

async function mount(
  api: ReturnType<typeof fakeApi>,
  props: Partial<Parameters<typeof SelfieStep>[0]> = {},
) {
  const onAttached = jest.fn();
  const onClosed = jest.fn();
  await renderScreen(
    {
      index: () => (
        <SelfieStep
          kind="start"
          target={{ runId: RUN }}
          onAttached={onAttached}
          onClosed={onClosed}
          {...props}
        />
      ),
    },
    { initialUrl: "/", api, session: live },
  );
  return { onAttached, onClosed };
}

beforeEach(() => {
  mockDemo = true;
  mockGranted = true;
  mockTake.mockReset().mockResolvedValue({ uri: "file:///cache/p.jpg", width: 3000, height: 4000 });
  (prepareUpload as jest.Mock)
    .mockReset()
    .mockResolvedValue({ uri: "file:///cache/p-small.jpg", type: "image/jpeg", name: "selfie.jpg" });
});

describe("web demo", () => {
  beforeEach(() => (isWeb as jest.Mock).mockReturnValue(true));

  test("a double tap attaches once", async () => {
    const api = fakeApi({ "POST /api/v1/demo/selfies": () => SELFIE });
    await mount(api);
    const button = await screen.findByRole("button", { name: "Use a demo photo" });
    await fireEvent.press(button);
    await fireEvent.press(button);
    await screen.findByText("Demo photo attached");
    expect(api.calls).toHaveLength(1);
  });

  test("shows the fan, attaches a demo photo and continues", async () => {
    const api = fakeApi({ "POST /api/v1/demo/selfies": () => SELFIE });
    const { onAttached } = await mount(api);
    expect(await screen.findByText("A photo of you two at the start line")).toBeTruthy();
    const photos = screen.getAllByTestId("demo-photo", { includeHiddenElements: true });
    expect(photos).toHaveLength(4);
    // Fixed pixel frames: a percentage width let react-native-web draw the pictures at full size.
    for (const p of photos) expect(typeof StyleSheet.flatten(p.props.style).width).toBe("number");
    // One tape strip, on the front photo only.
    expect(screen.getAllByTestId("tape", { includeHiddenElements: true })).toHaveLength(1);
    expect(
      screen.getByText(
        "On the phone app this step opens the live camera. The demo attaches an invented picture instead, never yours.",
      ),
    ).toBeTruthy();
    expect(mockTake).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "Use a demo photo" }));
    expect(await screen.findByText("Demo photo attached")).toBeTruthy();
    // The attached state keeps a framed photo with the check on its corner.
    expect(screen.getByTestId("attached-frame", { includeHiddenElements: true })).toBeTruthy();
    expect(api.calls).toHaveLength(1);
    expect(api.calls[0]?.path).toBe("/api/v1/demo/selfies");
    expect(api.calls[0]?.body).toEqual({ run_id: RUN });
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
    expect(onAttached).toHaveBeenCalledWith(SELFIE.selfie_id);
  });

  test("sends the enrollment id for a challenge and the finish copy", async () => {
    const api = fakeApi({ "POST /api/v1/demo/selfies": () => SELFIE });
    await mount(api, { kind: "finish", target: { enrollmentId: "e1" } });
    expect(await screen.findByText("And one at the finish. This one gets framed.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Use a demo photo" }));
    await screen.findByText("Demo photo attached");
    expect(api.calls[0]?.body).toEqual({ enrollment_id: "e1" });
  });

  test("429 sandbox-limit shows the 20 photo line", async () => {
    const api = fakeApi({ "POST /api/v1/demo/selfies": () => problemResponse(429, "sandbox-limit") });
    await mount(api);
    await fireEvent.press(await screen.findByRole("button", { name: "Use a demo photo" }));
    expect(
      await screen.findByText("This demo session has used its 20 photos. Start a fresh one to keep going."),
    ).toBeTruthy();
  });

  test("409 no-active-session shows the finished copy and closes", async () => {
    const api = fakeApi({ "POST /api/v1/demo/selfies": () => problemResponse(409, "no-active-session") });
    const { onClosed, onAttached } = await mount(api);
    await fireEvent.press(await screen.findByRole("button", { name: "Use a demo photo" }));
    expect(await screen.findByText("This run or challenge is already finished.")).toBeTruthy();
    expect(onClosed).toHaveBeenCalledTimes(1);
    expect(onAttached).not.toHaveBeenCalled();
  });
});

describe("phone", () => {
  beforeEach(() => (isWeb as jest.Mock).mockReturnValue(false));

  test("cameraDemo keeps the photo on the phone and posts to the demo endpoint", async () => {
    mockDemo = true;
    const api = fakeApi({ "POST /api/v1/demo/selfies": () => SELFIE });
    const { onAttached } = await mount(api);
    await fireEvent.press(await screen.findByRole("button", { name: "Take photo" }));
    expect(await screen.findByText("Your photo stays on this phone in the demo.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Use this photo" }));
    await waitFor(() => expect(onAttached).toHaveBeenCalledWith(SELFIE.selfie_id));
    expect(api.calls).toHaveLength(1);
    expect(api.calls[0]?.path).toBe("/api/v1/demo/selfies");
    expect(api.calls[0]?.headers["content-type"]).toMatch(/json/);
    expect(prepareUpload).not.toHaveBeenCalled();
  });

  test("cameraUpload posts multipart with the file field and kind in the query", async () => {
    mockDemo = false;
    const api = fakeApi({ "POST /api/v1/runs/:id/selfies": () => SELFIE });
    const { onAttached } = await mount(api, { kind: "finish" });
    await fireEvent.press(await screen.findByRole("button", { name: "Take photo" }));
    expect(screen.queryByText("Your photo stays on this phone in the demo.")).toBeNull();
    await fireEvent.press(await screen.findByRole("button", { name: "Use this photo" }));
    await waitFor(() => expect(onAttached).toHaveBeenCalledWith(SELFIE.selfie_id));
    expect(prepareUpload).toHaveBeenCalledWith("file:///cache/p.jpg");
    expect(api.calls[0]?.path).toBe(`/api/v1/runs/${RUN}/selfies`);
    expect(api.calls[0]?.headers["content-type"]).toMatch(/multipart\/form-data/);
    expect(String(api.calls[0]?.body)).toContain('name="file"');
  });

  test("Retake returns to the camera", async () => {
    mockDemo = false;
    await mount(fakeApi({}));
    await fireEvent.press(await screen.findByRole("button", { name: "Take photo" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Retake" }));
    expect(await screen.findByRole("button", { name: "Take photo" })).toBeTruthy();
  });

  test("422 image-too-large asks for a new photo", async () => {
    mockDemo = false;
    const api = fakeApi({ "POST /api/v1/runs/:id/selfies": () => problemResponse(422, "image-too-large") });
    const { onAttached } = await mount(api);
    await fireEvent.press(await screen.findByRole("button", { name: "Take photo" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Use this photo" }));
    expect(await screen.findByText("That photo could not be used. Take it again.")).toBeTruthy();
    expect(onAttached).not.toHaveBeenCalled();
  });
});

describe("phone: more cases", () => {
  beforeEach(() => (isWeb as jest.Mock).mockReturnValue(false));

  test("cameraDemo with the camera off still offers a demo photo", async () => {
    mockGranted = false;
    const api = fakeApi({ "POST /api/v1/demo/selfies": () => SELFIE });
    const { onAttached } = await mount(api);
    expect(await screen.findByRole("button", { name: "Allow the camera" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Use a demo photo" }));
    await screen.findByText("Demo photo attached");
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
    expect(onAttached).toHaveBeenCalledWith(SELFIE.selfie_id);
    expect(api.calls).toHaveLength(1);
  });

  test("cameraUpload with the camera off is blocked with the settings path", async () => {
    mockDemo = false;
    mockGranted = false;
    await mount(fakeApi({}));
    expect(await screen.findByRole("button", { name: "Open settings" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Use a demo photo" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Take photo" })).toBeNull();
  });

  test("cameraDemo sends the run id, or the enrollment id for a challenge", async () => {
    const api = fakeApi({ "POST /api/v1/demo/selfies": () => SELFIE });
    await mount(api);
    await fireEvent.press(await screen.findByRole("button", { name: "Take photo" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Use this photo" }));
    await waitFor(() => expect(api.calls).toHaveLength(1));
    expect(api.calls[0]?.body).toEqual({ run_id: RUN });
  });

  test("cameraDemo for an enrollment sends enrollment_id", async () => {
    const api = fakeApi({ "POST /api/v1/demo/selfies": () => SELFIE });
    await mount(api, { kind: "finish", target: { enrollmentId: "e1" } });
    await fireEvent.press(await screen.findByRole("button", { name: "Take photo" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Use this photo" }));
    await waitFor(() => expect(api.calls).toHaveLength(1));
    expect(api.calls[0]?.body).toEqual({ enrollment_id: "e1" });
  });

  test("409 no-active-session closes in the camera modes", async () => {
    mockDemo = false;
    const api = fakeApi({ "POST /api/v1/runs/:id/selfies": () => problemResponse(409, "no-active-session") });
    const { onClosed, onAttached } = await mount(api);
    await fireEvent.press(await screen.findByRole("button", { name: "Take photo" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Use this photo" }));
    expect(await screen.findByText("This run or challenge is already finished.")).toBeTruthy();
    expect(onClosed).toHaveBeenCalledTimes(1);
    expect(onAttached).not.toHaveBeenCalled();
  });

  test("a network error shows one line and allows a retry", async () => {
    mockDemo = false;
    let fail = true;
    const api = fakeApi({
      "POST /api/v1/runs/:id/selfies": () => {
        if (fail) throw new TypeError("offline");
        return SELFIE;
      },
    });
    const { onAttached } = await mount(api);
    await fireEvent.press(await screen.findByRole("button", { name: "Take photo" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Use this photo" }));
    expect(
      await screen.findByText("Could not reach the server. Check the connection and try again."),
    ).toBeTruthy();
    fail = false;
    await fireEvent.press(screen.getByRole("button", { name: "Use this photo" }));
    await waitFor(() => expect(onAttached).toHaveBeenCalledTimes(1));
  });

  test("the captured photo is deleted after attach and on Retake", async () => {
    mockDemo = false;
    const api = fakeApi({ "POST /api/v1/runs/:id/selfies": () => SELFIE });
    await mount(api);
    await fireEvent.press(await screen.findByRole("button", { name: "Take photo" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Retake" }));
    expect(discardPhoto).toHaveBeenCalledWith("file:///cache/p.jpg");
    (discardPhoto as jest.Mock).mockClear();
    await fireEvent.press(await screen.findByRole("button", { name: "Take photo" }));
    await fireEvent.press(await screen.findByRole("button", { name: "Use this photo" }));
    await waitFor(() => expect(discardPhoto).toHaveBeenCalledWith("file:///cache/p-small.jpg"));
    expect(discardPhoto).toHaveBeenCalledWith("file:///cache/p.jpg");
  });

  test("taps during and after the upload send exactly one request", async () => {
    mockDemo = false;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    (prepareUpload as jest.Mock).mockImplementation(async () => {
      await gate;
      return { uri: "file:///cache/p-small.jpg", type: "image/jpeg", name: "selfie.jpg" };
    });
    const api = fakeApi({ "POST /api/v1/runs/:id/selfies": () => SELFIE });
    const { onAttached } = await mount(api);
    await fireEvent.press(await screen.findByRole("button", { name: "Take photo" }));
    const use = await screen.findByRole("button", { name: "Use this photo" });
    const first = fireEvent.press(use);
    const second = fireEvent.press(use);
    release();
    await first;
    await second;
    await waitFor(() => expect(onAttached).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByLabelText("Attaching")).toBeNull());
    expect(screen.getByLabelText("Use this photo").props.accessibilityState.disabled).toBe(true);
    expect(screen.getByLabelText("Retake").props.accessibilityState.disabled).toBe(true);
    expect(api.calls).toHaveLength(1);
    expect(onAttached).toHaveBeenCalledTimes(1);
  });
});
