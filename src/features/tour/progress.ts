import { partStart, STEPS } from "./steps";

interface Progress {
  step: number;
  /** The ad the visitor submitted or opened during the tour. */
  assetId: string | null;
}

const KEY = "clearpath-tour";
const listeners = new Set<() => void>();
let current: Progress | null | undefined;

/** A reload clears forms and dialogs, so the tour picks up from the start of the part. */
function restore(): Progress | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Progress | null;
    return saved && STEPS[saved.step] && !STEPS[saved.step].finish
      ? { ...saved, step: partStart(STEPS[saved.step].part) }
      : null;
  } catch {
    return null;
  }
}

export const progress = {
  read: () => (current === undefined ? (current = restore()) : current),
  write: (next: Progress | null) => {
    current = next;
    if (next) sessionStorage.setItem(KEY, JSON.stringify(next));
    else sessionStorage.removeItem(KEY);
    listeners.forEach((l) => l());
  },
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
};
