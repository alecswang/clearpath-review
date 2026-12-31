"use client";

import { Compass, X } from "lucide-react";
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useAction } from "@/components/use-action";
import { chooseRole } from "./actions";

interface Step {
  as: string;
  href: string;
  title: string;
  text: string;
}

const STEPS: Step[] = [
  { as: "maya", href: "/submit", title: "Fix problems before you send", text: "You're Maya, a marketer. Click \"Fill in an example\", then \"Check it now\". The pre-check points to the exact words and suggests a fix." },
  { as: "dana", href: "/queue", title: "Know what to review next", text: "You're Dana, a reviewer. The queue puts the soonest deadline first. The score shows risk. Click it to see why." },
  { as: "dana", href: "/assets/CP-1001", title: "Decide with the evidence in front of you", text: "Each number in the copy matches a finding. Accept or dismiss each one, then request changes. Your confirmed findings write the feedback for you." },
  { as: "dana", href: "/assets/CP-1005", title: "Skip what you already checked", text: "This is version 2. You can see what the marketer fixed, what's still there and what's new, so you don't start over." },
  { as: "dana", href: "/affiliates", title: "Catch changes after approval", text: "Affiliates are outside websites that ClearPath pays for customers. CardWise changed an approved ad, and the scan caught it." },
  { as: "priya", href: "/rules?tab=rates", title: "Rates change, so approvals do too", text: "You're Priya, the compliance lead. Change a rate and preview which approved ads would go back to the queue." },
  { as: "priya", href: "/dashboard", title: "See if the team is getting faster", text: "The main number is decisions per reviewer per week. Violations found later make sure speed doesn't cost quality." },
];

const KEY = "clearpath-tour-step";
const listeners = new Set<() => void>();
const saved = {
  read: () => sessionStorage.getItem(KEY),
  write: (value: number | null) => {
    if (value === null) sessionStorage.removeItem(KEY);
    else sessionStorage.setItem(KEY, String(value));
    listeners.forEach((l) => l());
  },
  subscribe: (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

const TourContext = createContext<{ step: number | null; go: (step: number | null) => void; busy: boolean }>({ step: null, go: () => {}, busy: false });

export function TourProvider({ children }: { children: ReactNode }) {
  const raw = useSyncExternalStore(saved.subscribe, saved.read, () => null);
  const step = raw === null ? null : Math.min(Number(raw) || 0, STEPS.length - 1);
  const { busy, run } = useAction();
  const go = (next: number | null) => {
    saved.write(next);
    if (next !== null) run(() => chooseRole(STEPS[next].as, STEPS[next].href), undefined, () => saved.write(step));
  };
  return (
    <TourContext value={{ step, go, busy }}>
      {children}
      {step !== null && <TourCard step={step} />}
    </TourContext>
  );
}

function TourCard({ step }: { step: number }) {
  const { go, busy } = useContext(TourContext);
  const [small, setSmall] = useState(false);
  const current = STEPS[step];
  const last = step === STEPS.length - 1;
  if (small) {
    return (
      <Button look="primary" className="fixed bottom-24 left-4 z-40 shadow-lg" onClick={() => setSmall(false)}>
        <Compass className="size-4" aria-hidden /> Tour, step {step + 1} of {STEPS.length}
      </Button>
    );
  }
  return (
    <aside aria-label="Guided tour" className="fixed bottom-24 left-4 z-40 w-[min(21rem,calc(100vw-2rem))] rounded-lg bg-ink p-4 text-white shadow-xl">
      <div className="flex items-center justify-between text-xs text-white/70">
        <span>Step {step + 1} of {STEPS.length}</span>
        <span className="flex items-center gap-1">
          <button type="button" className="rounded px-2 py-1 hover:bg-white/10" onClick={() => setSmall(true)}>Hide</button>
          <button type="button" className="rounded p-1.5 hover:bg-white/10" onClick={() => go(null)} aria-label="End the tour"><X className="size-4" /></button>
        </span>
      </div>
      <p className="mt-1 font-bold" aria-live="polite">{current.title}</p>
      <p className="mt-1 text-sm text-white/85">{current.text}</p>
      <div className="mt-3 flex justify-between gap-2">
        <Button size="small" className="border-white/30 bg-transparent text-white hover:bg-white/10" disabled={step === 0 || busy} onClick={() => go(step - 1)}>Back</Button>
        <Button size="small" className="border-white bg-white text-ink hover:bg-white/90" busy={busy} onClick={() => go(last ? null : step + 1)}>{last ? "Finish" : "Next"}</Button>
      </div>
    </aside>
  );
}

export function TourButton() {
  const { step, go, busy } = useContext(TourContext);
  if (step !== null) return null;
  return (
    <Button look="quiet" size="small" busy={busy} onClick={() => go(0)} aria-label="Take the tour">
      <Compass className="size-4" aria-hidden /> <span className="sm:hidden">Tour</span><span className="hidden sm:inline">Take the tour</span>
    </Button>
  );
}

export function StartTour() {
  const { go, busy } = useContext(TourContext);
  return <Button look="primary" busy={busy} onClick={() => go(0)}>Take the 3-minute tour</Button>;
}
