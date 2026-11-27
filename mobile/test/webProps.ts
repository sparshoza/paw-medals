type Fiber = { memoizedProps: Record<string, unknown> | null; return: Fiber | null; type: unknown };

/**
 * The value a prop had on the component that rendered this host element (for example
 * `aria-selected` on a Pressable). React Native folds aria props into accessibilityState before
 * the host view, so the host props alone cannot show what react-native-web would put in the DOM.
 */
export function ownerProp(element: unknown, name: string): unknown {
  let fiber = (element as { unstable_fiber?: Fiber | null }).unstable_fiber ?? null;
  while (fiber) {
    if (fiber.memoizedProps && name in fiber.memoizedProps) return fiber.memoizedProps[name];
    if (fiber.return === null || typeof fiber.return.type === "string") return undefined;
    fiber = fiber.return;
  }
  return undefined;
}
