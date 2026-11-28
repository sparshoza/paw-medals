import AsyncStorage from "@react-native-async-storage/async-storage";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { readdirSync, readFileSync, statSync } from "fs";
import { join } from "path";
import { Text } from "react-native";
import { isWeb } from "../../src/platform";
import { session } from "../fixtures";
import { renderScreen } from "../render";

jest.mock("../../src/platform", () => ({ isWeb: jest.fn() }));

const live = { ...session, expiresAt: "2099-01-01T00:00:00Z" };
const routes = {
  "(tabs)/home": () => <Text>Home page</Text>,
  about: () => <Text>About page</Text>,
  index: () => <Text>Landing</Text>,
};

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.mocked(isWeb).mockReturnValue(true);
});

describe("demo banner (web shell, real expo-router Link)", () => {
  test("renders on a guarded route and its About link opens /about", async () => {
    const r = await renderScreen(routes, { initialUrl: "/home", session: live });
    expect(await screen.findByText("Demo with synthetic data")).toBeOnTheScreen();
    const link = screen.getByRole("link", { name: "About" });
    // A style array under Link asChild crashes react-native-web (Slot spreads it into an object).
    expect(Array.isArray(link.props.style)).toBe(false);
    await fireEvent.press(link);
    await waitFor(() => expect(r.getPathname()).toBe("/about"));
  });

  test("is not shown on the landing", async () => {
    await renderScreen(routes, { initialUrl: "/", session: null });
    await screen.findByText("Landing");
    expect(screen.queryByText("Demo with synthetic data")).toBeNull();
  });
});

describe("web document title", () => {
  const g = globalThis as { document?: unknown };
  let saved: unknown;
  beforeEach(() => {
    saved = g.document;
    g.document = { title: "", querySelectorAll: () => [] };
  });
  afterEach(() => {
    g.document = saved;
  });

  test("names the screen and follows navigation", async () => {
    const r = await renderScreen(routes, { initialUrl: "/home", session: live });
    await screen.findByText("Home page");
    const doc = g.document as { title: string };
    await waitFor(() => expect(doc.title).toBe("Home, Paw Medals"));
    await fireEvent.press(screen.getByRole("link", { name: "About" }));
    await waitFor(() => expect(r.getPathname()).toBe("/about"));
    await waitFor(() => expect(doc.title).toBe("About this demo, Paw Medals"));
  });
});

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.tsx$/.test(name) && !/\.test\.tsx$/.test(name) ? [p] : [];
  });
}

test("no Link asChild child takes a style array", () => {
  const root = join(__dirname, "..", "..");
  const offenders: string[] = [];
  for (const file of [...sources(join(root, "app")), ...sources(join(root, "src"))]) {
    const text = readFileSync(file, "utf8");
    let at = text.indexOf("asChild");
    while (at !== -1) {
      // The child element follows the Link opening tag; check its props up to the first ">".
      const child = text.slice(at, at + 1200);
      const open = child.indexOf("<", child.indexOf(">") + 1);
      // Its props run until the next element starts.
      const props = child.slice(open, child.indexOf("<", open + 1));
      if (/style=\{\[/.test(props)) offenders.push(file);
      at = text.indexOf("asChild", at + 1);
    }
  }
  expect(offenders).toEqual([]);
});
