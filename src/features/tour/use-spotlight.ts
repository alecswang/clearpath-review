import { useEffect, useRef, useState } from "react";
import { PHONE, placeCard, type Box } from "./place-card";
import { progress } from "./progress";
import { assetOnScreen, STEPS } from "./steps";

interface View {
  /** The step this view was measured for. */
  step: number;
  lit: Box | null;
  /** Fades the light in and out without moving it. */
  on: boolean;
  ring: Box | null;
  card: { left: number; top: number } | null;
  waiting: boolean;
  lost: boolean;
  working: boolean;
}

const PADDING = 6;
const FADE_OUT = 160;
const SHOW_SPINNER_AFTER = 500;
/** A page can be slow to arrive. A control that was there and then went away is not coming back. */
const NEVER_CAME = 8000;
const WENT_AWAY = 1200;
const WRONG_PAGE = 800;

const around = (el: Element, padding: number): Box => {
  const r = el.getBoundingClientRect();
  return {
    left: Math.round(r.left - padding),
    top: Math.round(r.top - padding),
    width: Math.round(r.width + padding * 2),
    height: Math.round(r.height + padding * 2),
  };
};

function bringIntoView(target: Element, press: Element) {
  if (target.closest("[role=dialog]")) return press.scrollIntoView({ block: "nearest" });
  const header = (document.querySelector("header")?.offsetHeight ?? 0) + PADDING * 2;
  // Phones keep the bottom of the screen for the card.
  const bottom = window.innerWidth < PHONE ? window.innerHeight * 0.55 : window.innerHeight - 16;
  const box = target.getBoundingClientRect();
  const main = press.getBoundingClientRect();
  const fits = box.height < bottom - header;
  const { top, bottom: end } = fits ? box : main;
  if (top < header || end > bottom)
    window.scrollBy({ top: (fits ? box.top : Math.min(box.top, main.bottom - bottom + header)) - header });
}

/** Follows the current step on the page: finds what to light up, keeps the light on it, and moves on when the visitor has done it. */
export function useSpotlight({
  index,
  assetId,
  busy,
  reopen,
  end,
}: {
  index: number;
  assetId: string | null;
  busy: boolean;
  reopen: () => void;
  end: () => void;
}) {
  const cardRef = useRef<HTMLElement>(null);
  const busyRef = useRef(busy);
  /** The step the tour already tried to bring back, so it tries only once. */
  const reopened = useRef<number | null>(null);
  const [view, setView] = useState<View>({
    step: -1,
    lit: null,
    on: false,
    ring: null,
    card: null,
    waiting: false,
    lost: false,
    working: false,
  });

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  useEffect(() => {
    const step = STEPS[index];
    const started = performance.now();
    let lastSeen = started;
    let placedAt = 0;
    /** The target has been on the page. A dialog step only starts because its dialog opened. */
    let seen = step.dialog === true;
    /** The light is on it. */
    let found = false;
    let wasWorking = false;
    let shown: HTMLElement | null = null;
    let changed = started;
    let last = "";
    let frame = 0;

    const show = (next: Partial<View>) => {
      const key = JSON.stringify(next);
      if (key === last) return;
      last = key;
      setView((old) => ({ ...old, ...next }));
    };
    const moveTo = (next: number) =>
      progress.write({ step: next, assetId: step.keepsAsset ? assetOnScreen() : assetId });

    const tick = () => {
      frame = requestAnimationFrame(tick);
      const now = performance.now();
      const target =
        step
          .light?.(assetId)
          .map((s) => document.querySelector(s))
          .find((el) => el !== null) ?? null;
      const press =
        (target && step.press && target.querySelector<HTMLElement>(step.press())) || (target as HTMLElement | null);
      const working = press?.getAttribute("aria-busy") === "true";

      seen ||= target !== null;
      if (seen || step.skippable) {
        if (step.done === "pressed" ? wasWorking && !working && press !== null : step.done?.(assetId))
          return moveTo(index + 1);
        // The dialog closed. If its button had been working, the job is done. Otherwise the visitor backed out.
        if (step.dialog && !target) return moveTo(wasWorking ? index + 1 : index - 1);
      }
      wasWorking ||= working;

      if (step.light && !target) {
        if (busyRef.current) lastSeen = now;
        const gone = now - lastSeen;
        const wrongPage = step.open !== undefined && window.location.pathname !== step.open.href.split("?")[0];
        const lost = gone > (seen ? WENT_AWAY : wrongPage ? WRONG_PAGE : NEVER_CAME);
        if (lost && reopened.current !== index) {
          reopened.current = index;
          lastSeen = now;
          reopen();
          return;
        }
        const size = cardRef.current;
        const middle =
          size &&
          placeCard(
            null,
            { width: size.offsetWidth, height: size.offsetHeight },
            { width: document.documentElement.clientWidth, height: window.innerHeight },
          );
        return show(
          lost
            ? { step: index, on: false, ring: null, card: middle, waiting: false, lost: true, working: false }
            : { on: false, ring: null, waiting: now - started > SHOW_SPINNER_AFTER },
        );
      }

      // The old light fades out before anything new appears.
      if (!placedAt && now - started < FADE_OUT) return show({ on: false, ring: null });
      lastSeen = now;
      if (target && press && !found) {
        found = true;
        reopened.current = null;
        shown = press;
        bringIntoView(target, press);
        if (step.todo && !step.dialog) press.focus({ preventScroll: true });
      }
      // A step can circle a second control, like "Preview" after a rate is typed. Waiting a moment avoids scrolling while someone types.
      if (press === shown) changed = now;
      else if (press && now - changed > 1000) {
        shown = press;
        bringIntoView(press, press);
      }
      const lit = target && around(target, target.matches("[role=dialog], [data-finding-card]") ? 0 : PADDING);
      const ring = press && around(press, press === target ? PADDING : 4);
      const size = cardRef.current;
      placedAt ||= now;
      show({
        step: index,
        lit,
        on: lit !== null && now > placedAt,
        ring,
        card:
          size &&
          placeCard(
            lit,
            { width: size.offsetWidth, height: size.offsetHeight },
            { width: document.documentElement.clientWidth, height: window.innerHeight },
            ring,
          ),
        waiting: false,
        lost: false,
        working,
      });
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [index, assetId, reopen]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector("[role=dialog]")) end();
    };
    // Capturing means this runs before a dialog closes itself, so one press never closes both.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [end]);

  const ready = view.step === index && view.card !== null;
  useEffect(() => {
    if (ready) cardRef.current?.querySelector<HTMLElement>("[data-tour-next]")?.focus({ preventScroll: true });
  }, [ready, index]);

  return { cardRef, ready, ...view };
}
