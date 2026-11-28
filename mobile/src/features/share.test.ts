import { endsSession } from "../api/images.types";
import { fakeApi, problemResponse } from "../../test/fakeApi";
import { saveImage, shareImage } from "./share.web";

jest.mock("../config", () => ({ config: { apiUrl: "http://api.test", demoUrl: "https://demo.test" } }));

const MESSAGE = "Biscuit finished the 100 Mile Challenge. Paw Medals https://demo.test";
const PATH = "/api/v1/enrollments/abc/reward/print.png";
const ROUTE = "GET /api/v1/enrollments/:id/reward/print.png";
const png = () =>
  new Response(new Uint8Array([137, 80, 78, 71]), { status: 200, headers: { "Content-Type": "image/png" } });

const realFetch = global.fetch;
const realNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
const realDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
const realCreate = URL.createObjectURL;
const realRevoke = URL.revokeObjectURL;

function setGlobal(name: string, value: unknown) {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}

// download() frees its object URL on a 10 s timer: fake timers keep that timer out of the worker.
beforeEach(() => {
  jest.useFakeTimers();
  URL.createObjectURL = jest.fn(() => "blob:x");
  URL.revokeObjectURL = jest.fn();
});
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
  global.fetch = realFetch;
  URL.createObjectURL = realCreate;
  URL.revokeObjectURL = realRevoke;
  if (realNavigator) Object.defineProperty(globalThis, "navigator", realNavigator);
  if (realDocument) Object.defineProperty(globalThis, "document", realDocument);
  else delete (globalThis as { document?: unknown }).document;
});

function fakeDocument() {
  const anchor = { href: "", download: "", click: jest.fn(), remove: jest.fn() };
  setGlobal("document", {
    createElement: jest.fn(() => anchor),
    body: { appendChild: jest.fn(), removeChild: jest.fn() },
  });
  return anchor;
}

test("shares one file with the message when the browser allows it", async () => {
  const api = fakeApi({ [ROUTE]: png });
  global.fetch = api.fetch;
  const share = jest.fn().mockResolvedValue(undefined);
  setGlobal("navigator", { share, canShare: jest.fn(() => true) });
  const out = await shareImage({ path: PATH, token: "tok", filename: "biscuit-finish-photo.png", message: MESSAGE });
  expect(out).toBe("shared");
  expect(api.calls[0]?.headers.authorization).toBe("Bearer tok");
  const arg = share.mock.calls[0]?.[0] as { files: File[]; text: string };
  expect(arg.files).toHaveLength(1);
  expect(arg.files[0]?.name).toBe("biscuit-finish-photo.png");
  expect(arg.text).toBe(MESSAGE);
});

test("a dismissed share sheet is cancelled, not an error", async () => {
  global.fetch = fakeApi({ [ROUTE]: png }).fetch;
  const abort = Object.assign(new Error("dismissed"), { name: "AbortError" });
  setGlobal("navigator", { share: jest.fn().mockRejectedValue(abort), canShare: () => true });
  const out = await shareImage({ path: PATH, token: "tok", filename: "a.png", message: MESSAGE });
  expect(out).toBe("cancelled");
});

test("falls back to a download when files cannot be shared", async () => {
  global.fetch = fakeApi({ [ROUTE]: png }).fetch;
  const share = jest.fn();
  setGlobal("navigator", { share, canShare: () => false });
  const anchor = fakeDocument();
  const out = await shareImage({ path: PATH, token: "tok", filename: "biscuit-finish-photo.png", message: MESSAGE });
  expect(out).toBe("downloaded");
  expect(share).not.toHaveBeenCalled();
  expect(anchor.download).toBe("biscuit-finish-photo.png");
  expect(anchor.click).toHaveBeenCalledTimes(1);
});

test("saveImage downloads the file", async () => {
  global.fetch = fakeApi({ [ROUTE]: png }).fetch;
  const anchor = fakeDocument();
  await saveImage(PATH, "save.png", "tok");
  expect(anchor.download).toBe("save.png");
  expect(anchor.click).toHaveBeenCalledTimes(1);
});

test("a loaded copy is shared with no new API request", async () => {
  const api = fakeApi({});
  const local = jest.fn(async () => png());
  global.fetch = ((input: RequestInfo | URL) => (String(input).startsWith("blob:") ? local() : api.fetch(input))) as typeof fetch;
  const share = jest.fn().mockResolvedValue(undefined);
  setGlobal("navigator", { share, canShare: () => true });
  const out = await shareImage({ path: PATH, token: "tok", filename: "a.png", message: MESSAGE, uri: "blob:loaded" });
  expect(out).toBe("shared");
  expect(api.calls).toHaveLength(0);
  expect(share).toHaveBeenCalledTimes(1);
});

test("a 401 surfaces as a typed error with the token it was sent with", async () => {
  global.fetch = fakeApi({ [ROUTE]: () => problemResponse(401, "session-expired") }).fetch;
  const err = await shareImage({ path: PATH, token: "tok", filename: "a.png", message: MESSAGE }).catch((e) => e);
  expect(endsSession(err)).toBe(true);
  expect(err.token).toBe("tok");
});

test("the download frees its object URL after the click, not before", async () => {
  global.fetch = fakeApi({ [ROUTE]: png }).fetch;
  fakeDocument();
  await saveImage(PATH, "save.png", "tok");
  expect(URL.revokeObjectURL).not.toHaveBeenCalled();
  jest.runAllTimers();
  expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
});
