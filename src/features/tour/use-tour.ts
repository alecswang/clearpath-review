import { useCallback, useEffect, useRef, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { useAction } from "@/components/use-action";
import { chooseRole } from "@/features/shell/actions";
import { progress } from "./progress";
import { reopenStep, roleAt, STEPS } from "./steps";

const MARK = "clearpathTour";
const marked = () => Boolean(window.history.state?.[MARK]);

/**
 * Adds a history entry for the same page, so the browser's Back button lands on this page
 * and the tour can take one step back instead of the page changing underneath it.
 */
function catchBackButton() {
  if (!marked()) window.history.pushState({ ...window.history.state, [MARK]: true }, "", window.location.href);
}

/** Moves between steps, and keeps the page, the demo role and the browser history in line with the current one. */
export function useTour() {
  const at = useSyncExternalStore(progress.subscribe, progress.read, () => null);
  const { busy, run } = useAction();
  const step = at?.step ?? null;

  const go = useCallback(
    (next: number) => {
      const from = progress.read();
      if (!from) return;
      toast.dismiss();
      const move = () => {
        // The visitor may have closed the tour while the page was loading.
        if (progress.read() === from) progress.write({ step: next, assetId: from.assetId });
      };
      const open = STEPS[next].open;
      const here = window.location.pathname + window.location.search;
      // The same step again means its page went missing, so that always opens it.
      if (!open || (next !== from.step && here === open.href && roleAt(from.step) === open.as)) return move();
      // The step changes when the new page is ready. If it can't open, the tour stays where it is.
      run(() => chooseRole(open.as, open.href), move);
    },
    [run],
  );

  const end = useCallback(() => {
    progress.write(null);
    if (marked()) window.history.back();
  }, []);

  const back = useCallback(() => {
    const now = progress.read();
    if (!now) return;
    if (now.step === 0) return progress.write(null);
    if (STEPS[now.step].dialog) {
      progress.write({ ...now, step: now.step - 1 });
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      return;
    }
    go(now.step - (STEPS[now.step].back ?? 1));
  }, [go]);

  const latest = useRef({ busy, back });
  useEffect(() => {
    latest.current = { busy, back };
  });

  useEffect(() => {
    if (step !== null && !busy) catchBackButton();
  }, [step, busy]);

  const running = step !== null;
  useEffect(() => {
    if (!running) return;
    const onPop = () => {
      if (!latest.current.busy) latest.current.back();
      setTimeout(() => progress.read() && catchBackButton(), 0);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [running]);

  return {
    at,
    busy,
    go,
    back,
    end,
    start: () => progress.write({ step: 0, assetId: null }),
    reopen: useCallback(() => go(reopenStep(progress.read()?.step ?? 0)), [go]),
  };
}
