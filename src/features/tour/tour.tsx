"use client";

import { Compass, LoaderCircle, MousePointerClick, X } from "lucide-react";
import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAction } from "@/components/use-action";
import { chooseRole } from "@/features/shell/actions";
import { PARTS, partStart, STEPS } from "./steps";
import { progress } from "./progress";
import { useSpotlight } from "./use-spotlight";

const TourContext = createContext<{ running: boolean; start: () => void }>({ running: false, start: () => {} });

export function TourProvider({ children }: { children: ReactNode }) {
  const at = useSyncExternalStore(progress.subscribe, progress.read, () => null);
  return (
    <TourContext value={{ running: at !== null, start: () => progress.write({ step: 0, assetId: null }) }}>
      {children}
      {at && <Spotlight key={at.step} index={at.step} assetId={at.assetId} />}
    </TourContext>
  );
}

/** Dims the page, lights up one part of it and says what to do there. */
function Spotlight({ index, assetId }: { index: number; assetId: string | null }) {
  const step = STEPS[index];
  const { busy, run } = useAction();
  const goTo = (next: number) => {
    toast.dismiss();
    if (next >= STEPS.length) return progress.write(null);
    const { open } = STEPS[next];
    const move = () => progress.write({ step: next, assetId });
    if (!open) return move();
    // The step changes first, so the light is ready when the page arrives. If the page can't open, the tour comes back here.
    move();
    run(() => chooseRole(open.as, open.href), undefined, () => progress.write({ step: index, assetId }));
  };
  const { cardRef, lit, ring, card, settled, lost, working } = useSpotlight(step, assetId, index);
  const end = () => progress.write(null);
  const lastPart = step.part === PARTS.length - 1;

  return (
    <div data-tour-layer>
      {lit ? (
        <>
          <div aria-hidden className={`pointer-events-none fixed z-60 rounded-lg shadow-[0_0_0_200vmax_rgb(12_22_30/0.68)] ${settled ? "" : "transition-all duration-300"}`} style={lit} />
          {/* Clicks only get through where the page is lit. */}
          <div aria-hidden className="pointer-events-auto fixed inset-x-0 top-0 z-60" style={{ height: Math.max(0, lit.top) }} />
          <div aria-hidden className="pointer-events-auto fixed inset-x-0 bottom-0 z-60" style={{ top: lit.top + lit.height }} />
          <div aria-hidden className="pointer-events-auto fixed left-0 z-60" style={{ top: lit.top, height: lit.height, width: Math.max(0, lit.left) }} />
          <div aria-hidden className="pointer-events-auto fixed right-0 z-60" style={{ top: lit.top, height: lit.height, left: lit.left + lit.width }} />
        </>
      ) : (
        <div aria-hidden className="pointer-events-auto fixed inset-0 z-60 bg-[rgb(12_22_30/0.68)]" />
      )}
      {ring && step.todo && !working && (
        <div aria-hidden className="pointer-events-none fixed z-60 animate-spot rounded-lg border-3 border-spot" style={ring} />
      )}
      <aside
        ref={cardRef}
        aria-label="Guided tour"
        aria-live="polite"
        className={`pointer-events-auto fixed z-61 w-[min(21.5rem,calc(100vw-1.5rem))] rounded-lg bg-ink p-4 text-white shadow-2xl ring-1 ring-white/15 ${card ? "" : "invisible"} ${settled ? "" : "transition-[left,top] duration-300"}`}
        style={card ?? { left: 0, top: 0 }}
      >
        <div className="flex items-center justify-between text-xs text-white/75">
          <span>Part {step.part + 1} of {PARTS.length}: {PARTS[step.part]}</span>
          <span className="flex items-center gap-1">
            {!lastPart && <button type="button" disabled={busy} className="rounded px-1.5 py-1 underline underline-offset-2 hover:bg-white/10" onClick={() => goTo(partStart(step.part + 1))}>Skip this part</button>}
            <button type="button" className="-mr-1.5 rounded p-1.5 hover:bg-white/10" onClick={end} aria-label="End the tour"><X className="size-4" /></button>
          </span>
        </div>
        <div aria-hidden className="mt-1 h-1 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-spot" style={{ width: `${((index + 1) / STEPS.length) * 100}%` }} /></div>
        {lost ? (
          <p className="mt-3 text-sm">This step isn&apos;t on the screen any more.</p>
        ) : (
          <>
            <p className="mt-3 text-base font-bold">{step.title}</p>
            <p className="mt-1 text-sm text-white/85">{step.text}</p>
            {step.todo && (
              <p className="mt-3 flex gap-2 rounded-md bg-white/10 px-3 py-2 text-sm font-semibold">
                {working && step.waiting ? <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin text-spot" aria-hidden /> : <MousePointerClick className="mt-0.5 size-4 shrink-0 text-spot" aria-hidden />}
                {working && step.waiting ? step.waiting : step.todo}
              </p>
            )}
          </>
        )}
        {(lost || step.next) && <div className="mt-3 flex justify-end">
          {lost ? (
            <Button size="small" className="border-white bg-white text-ink hover:bg-white/90" busy={busy} onClick={() => goTo(partStart(step.part))}>Restart this part</Button>
          ) : step.next && (
            <Button data-tour-next size="small" className="border-white bg-white text-ink hover:bg-white/90" busy={busy} onClick={() => goTo(index + 1)}>{step.next}</Button>
          )}
        </div>}
      </aside>
    </div>
  );
}

export function TourButton() {
  const { running, start } = useContext(TourContext);
  if (running) return null;
  return (
    <Button look="quiet" size="small" onClick={start} aria-label="Take the tour">
      <Compass className="size-4" aria-hidden /> <span className="sm:hidden">Tour</span><span className="hidden sm:inline">Take the tour</span>
    </Button>
  );
}

export function StartTour() {
  const { start } = useContext(TourContext);
  return <Button look="primary" onClick={start}>Take the 3-minute tour</Button>;
}
