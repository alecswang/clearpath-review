"use client";

import { ChevronLeft, CircleCheck, Compass, LoaderCircle, MousePointerClick, X } from "lucide-react";
import { createContext, useContext, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Box } from "./place-card";
import { PARTS, partStart, STEPS } from "./steps";
import { useSpotlight } from "./use-spotlight";
import { useTour } from "./use-tour";

const TourContext = createContext<{ running: boolean; start: () => void }>({ running: false, start: () => {} });

export function TourProvider({ children }: { children: ReactNode }) {
  const { at, start, ...controls } = useTour();
  return (
    <TourContext value={{ running: at !== null, start }}>
      {children}
      {at && <Spotlight index={at.step} assetId={at.assetId} {...controls} />}
    </TourContext>
  );
}

/** Dims the page, lights up one part of it and says what to do there. */
function Spotlight({
  index,
  assetId,
  busy,
  go,
  back,
  end,
  reopen,
}: { index: number; assetId: string | null } & Omit<ReturnType<typeof useTour>, "at" | "start">) {
  const step = STEPS[index];
  const { cardRef, ready, lit, on, ring, card, waiting, lost, working } = useSpotlight({
    index,
    assetId,
    busy,
    reopen,
    end,
  });
  const last = index === STEPS.length - 1;
  const small = "rounded px-1.5 py-1 hover:bg-white/10 disabled:opacity-50";

  return (
    <div data-tour-layer className="animate-appear">
      {/* The shadow dims the page around the light. The light's own background fades, so it turns on and off in place. */}
      <div
        aria-hidden
        className={cn(
          "pointer-events-none fixed z-60 rounded-lg shadow-[0_0_0_200vmax_var(--dim)] transition-[background-color] duration-200 [--dim:rgb(12_22_30/0.68)]",
          on ? "bg-transparent" : "bg-(--dim)",
        )}
        style={lit ?? { left: 0, top: 0, width: 0, height: 0 }}
      />
      <Blocker open={!ready || lost ? null : step.free ? lit : step.todo ? ring : null} />
      {ready && ring && step.todo && !working && (
        <div
          key={index}
          aria-hidden
          className="pointer-events-none fixed z-60 animate-spot rounded-lg border-3 border-spot"
          style={ring}
        />
      )}
      {waiting && !ready && (
        <LoaderCircle
          aria-label="Loading"
          className="fixed top-1/2 left-1/2 z-61 -mt-4 -ml-4 size-8 animate-spin text-white"
        />
      )}

      <aside
        ref={cardRef}
        aria-label="Guided tour"
        aria-live="polite"
        className={cn("pointer-events-auto fixed z-61 w-[min(21.5rem,calc(100vw-1.5rem))]", !ready && "invisible")}
        style={card ?? { left: 0, top: 0 }}
      >
        <div
          key={`${index}-${ready}`}
          className="animate-appear rounded-lg bg-ink p-4 text-white shadow-2xl ring-1 ring-white/15"
        >
          <div className="flex items-center justify-between text-xs text-white/75">
            <span className="flex items-center gap-1">
              {index > 0 && !step.finish && (
                <button type="button" disabled={busy} onClick={back} aria-label="Back" className={cn(small, "-ml-1.5")}>
                  <ChevronLeft className="size-4" />
                </button>
              )}
              {step.finish ? "All done" : `Part ${step.part + 1} of ${PARTS.length}: ${PARTS[step.part]}`}
            </span>
            <span className="flex items-center gap-1">
              {step.part < PARTS.length - 1 && (
                <button
                  type="button"
                  disabled={busy}
                  className={cn(small, "underline underline-offset-2")}
                  onClick={() => go(partStart(step.part + 1))}
                >
                  Skip this part
                </button>
              )}
              <button type="button" className={cn(small, "-mr-1.5")} onClick={end} aria-label="End the tour">
                <X className="size-4" />
              </button>
            </span>
          </div>
          <div aria-hidden className="mt-1 h-1 overflow-hidden rounded-full bg-white/15">
            <div className="h-full rounded-full bg-spot" style={{ width: `${((index + 1) / STEPS.length) * 100}%` }} />
          </div>
          {lost ? (
            <p className="mt-3 text-sm">This step isn&apos;t on the screen any more.</p>
          ) : (
            <>
              {step.finish && <CircleCheck aria-hidden className="mt-4 size-10 text-spot" />}
              <p className={cn("mt-3 font-bold", step.finish ? "text-lg" : "text-base")}>{step.title}</p>
              <p className="mt-1 text-sm text-white/85">{step.text}</p>
              {step.todo && (
                <p className="mt-3 flex gap-2 rounded-md bg-white/10 px-3 py-2 text-sm font-semibold">
                  {working && step.waiting ? (
                    <LoaderCircle className="mt-0.5 size-4 shrink-0 animate-spin text-spot" aria-hidden />
                  ) : (
                    <MousePointerClick className="mt-0.5 size-4 shrink-0 text-spot" aria-hidden />
                  )}
                  {working && step.waiting ? step.waiting : step.todo}
                </p>
              )}
            </>
          )}
          {(lost || step.next) && (
            <div className="mt-3 flex justify-end">
              <Button
                data-tour-next
                size="small"
                className="border-white bg-white text-ink hover:bg-white/90"
                busy={busy}
                onClick={() => (lost ? reopen() : last ? end() : go(index + 1))}
              >
                {lost ? "Go back to it" : step.next}
              </Button>
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}

/** Stops clicks everywhere except one opening, so a stray click can't leave the tour. The page still scrolls. */
function Blocker({ open }: { open: Box | null }) {
  const wall = "pointer-events-auto fixed z-60";
  if (!open) return <div aria-hidden className={cn(wall, "inset-0")} />;
  const { left, top, width, height } = open;
  return (
    <>
      <div aria-hidden className={cn(wall, "inset-x-0 top-0")} style={{ height: Math.max(0, top) }} />
      <div aria-hidden className={cn(wall, "inset-x-0 bottom-0")} style={{ top: top + height }} />
      <div aria-hidden className={cn(wall, "left-0")} style={{ top, height, width: Math.max(0, left) }} />
      <div aria-hidden className={cn(wall, "right-0")} style={{ top, height, left: left + width }} />
    </>
  );
}

export function TourButton() {
  const { running, start } = useContext(TourContext);
  if (running) return null;
  return (
    <Button look="quiet" size="small" onClick={start} aria-label="Take the tour">
      <Compass className="size-4" aria-hidden /> <span className="sm:hidden">Tour</span>
      <span className="hidden sm:inline">Take the tour</span>
    </Button>
  );
}

export function StartTour() {
  const { start } = useContext(TourContext);
  return (
    <Button look="primary" onClick={start}>
      Take the 3-minute tour
    </Button>
  );
}
