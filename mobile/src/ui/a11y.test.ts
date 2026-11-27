import { announce } from "./a11y";

jest.mock("../platform", () => ({ isWeb: () => true }));

describe("announce on web", () => {
  const g = globalThis as unknown as { document?: unknown };
  const original = g.document;
  afterEach(() => {
    g.document = original;
    jest.useRealTimers();
  });

  test("does nothing without a document", () => {
    g.document = undefined;
    expect(() => announce("hello")).not.toThrow();
  });

  test("creates the live region lazily when document.body is missing", () => {
    jest.useFakeTimers();
    const el = { setAttribute: jest.fn(), style: { cssText: "" }, textContent: "" };
    const doc = {
      body: null as null | { appendChild: jest.Mock; contains: jest.Mock },
      createElement: jest.fn(() => el),
    };
    g.document = doc;
    expect(() => announce("one")).not.toThrow();
    expect(doc.createElement).not.toHaveBeenCalled();

    const body = { appendChild: jest.fn(), contains: jest.fn(() => true) };
    doc.body = body;
    announce("two");
    expect(body.appendChild).toHaveBeenCalledWith(el);
    jest.advanceTimersByTime(40);
    expect(el.textContent).toBe("two");
  });
});
