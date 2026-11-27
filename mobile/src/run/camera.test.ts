import { prepareUpload, selfieMode } from "./camera";

const mockManipulate = jest.fn();
jest.mock("expo-image-manipulator", () => ({
  ImageManipulator: { manipulate: (...a: unknown[]) => mockManipulate(...a) },
  SaveFormat: { JPEG: "jpeg" },
}));

function chain(width: number, height: number, uri: string) {
  const saveAsync = jest.fn().mockResolvedValue({ uri });
  const image = { width, height, saveAsync };
  const resize = jest.fn();
  const ctx = { resize, renderAsync: jest.fn().mockResolvedValue(image) };
  resize.mockReturnValue(ctx);
  return { ctx, image, resize, saveAsync };
}

describe("selfieMode", () => {
  test("web and the hosted demo never upload", () => {
    expect(selfieMode(true, false)).toBe("demo");
    expect(selfieMode(true, true)).toBe("demo");
    expect(selfieMode(false, true)).toBe("cameraDemo");
    expect(selfieMode(false, false)).toBe("cameraUpload");
  });
});

describe("prepareUpload", () => {
  beforeEach(() => mockManipulate.mockReset());

  test("shrinks a tall photo to 1600 on the long side and saves JPEG at 0.7", async () => {
    const first = chain(3000, 4000, "unused");
    const second = chain(1200, 1600, "file:///cache/out.jpg");
    mockManipulate.mockReturnValueOnce(first.ctx).mockReturnValueOnce(second.ctx);
    const file = await prepareUpload("file:///cache/in.jpg");
    expect(second.resize).toHaveBeenCalledWith({ height: 1600 });
    expect(second.saveAsync).toHaveBeenCalledWith({ compress: 0.7, format: "jpeg" });
    expect(file).toEqual({ uri: "file:///cache/out.jpg", type: "image/jpeg", name: "selfie.jpg" });
  });

  test("keeps a small photo's size but still re-encodes it", async () => {
    const only = chain(1000, 800, "file:///cache/small.jpg");
    mockManipulate.mockReturnValueOnce(only.ctx);
    const file = await prepareUpload("file:///cache/in.jpg");
    expect(only.resize).not.toHaveBeenCalled();
    expect(only.saveAsync).toHaveBeenCalledWith({ compress: 0.7, format: "jpeg" });
    expect(file.uri).toBe("file:///cache/small.jpg");
  });
});
