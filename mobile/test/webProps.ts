type Fiber = { memoizedProps: Record<string, unknown> | null; return: Fiber | null; type: unknown };

/**
 * The value a prop was given on a component that rendered this host element (for example
 * `aria-selected` on a Pressable, or `fill` on an svg Circle). React Native folds aria props into
 * accessibilityState before the host view and svg colours are processed into numbers, so the
 * host props alone cannot show what react-native-web would put in the DOM.
 */
export function ownerProp(element: unknown, name: string): unknown {
  let fiber = (element as { unstable_fiber?: Fiber | null }).unstable_fiber?.return ?? null;
  while (fiber && typeof fiber.type !== "string") {
    const value = fiber.memoizedProps?.[name];
    // Processed values (svg colour objects) are skipped: the plain value is what the code passed.
    if (value !== undefined && value !== null && typeof value !== "object" && typeof value !== "function") {
      return value;
    }
    fiber = fiber.return;
  }
  return undefined;
}
