// eslint-disable-next-line @typescript-eslint/no-require-imports
const React = require("react") as typeof import("react");

/**
 * React keeps a module-level act scope depth. Each act records the depth it started at and, when it
 * settles, restores that value. Two async acts that overlap (two presses fired in one frame with
 * Promise.all) and settle in start order leave the depth at 1 for the rest of the file: no later act
 * ever flushes its queue, so every later test renders an empty screen. Settling in reverse start
 * order restores the depth exactly.
 *
 * `keepActsNested` wraps React.act while one call runs, so each act started inside it holds back its
 * own settle until the acts started after it have settled. Handlers still run in the same tick.
 * Only calls made through it are reordered; other acts are never held back, so they cannot deadlock.
 * This module must load before @testing-library/react-native, which captures React.act on import.
 */
type Thenable = { then: (resolve: (v: unknown) => void, reject: (e: unknown) => void) => void };
const originalAct = React.act as unknown as (cb: () => unknown) => Thenable;

let nesting = false;
let seq = 0;
const open = new Map<number, { done: Promise<void>; awaited: boolean }>();

function act(callback: () => unknown): Thenable {
  let isAsync = false;
  const result = originalAct(() => {
    const value = callback() as { then?: unknown } | null;
    if (value !== null && typeof value === "object" && typeof value.then === "function") {
      isAsync = true;
    }
    return value;
  });
  if (!nesting || !isAsync) return result;

  const id = ++seq;
  let release!: () => void;
  const entry = {
    awaited: false,
    done: new Promise<void>((r) => {
      release = r;
    }),
  };
  open.set(id, entry);
  const settle = () => {
    open.delete(id);
    release();
  };
  return {
    then(resolve, reject) {
      entry.awaited = true;
      void (async () => {
        // Overlapping calls reach their then() in consecutive microtasks; let them register.
        for (let i = 0; i < 4; i++) await Promise.resolve();
        for (;;) {
          const later = [...open]
            .filter(([other, e]) => other > id && e.awaited)
            .map(([, e]) => e.done);
          if (later.length === 0) break;
          await Promise.all(later);
        }
        result.then(
          (value) => {
            settle();
            resolve(value);
          },
          (error) => {
            settle();
            reject(error);
          },
        );
      })();
    },
  };
}

(React as unknown as { act: typeof act }).act = act;

/** Runs `start` (which should begin a testing-library event) with act settling kept in LIFO order. */
export function keepActsNested<T>(start: () => T): T {
  nesting = true;
  try {
    return start();
  } finally {
    nesting = false;
  }
}
