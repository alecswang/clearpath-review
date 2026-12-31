import { useEffect, useRef, useState } from "react";
import { PHONE, placeCard, type Box } from "./place-card";
import { progress } from "./progress";
import { assetOnScreen, type Step } from "./steps";

interface View {
  lit: Box | null;
  ring: Box | null;
  card: { left: number; top: number } | null;
  /** The light has finished moving, so from here it sticks to the page while scrolling. */
  settled: boolean;
  lost: boolean;
  working: boolean;
}

const PADDING = 6;
const LOST_AFTER = 4000;

const around = (el: Element, padding: number): Box => {
  const r = el.getBoundingClientRect();
  return { left: Math.round(r.left - padding), top: Math.round(r.top - padding), width: Math.round(r.width + padding * 2), height: Math.round(r.height + padding * 2) };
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
  if (top < header || end > bottom) window.scrollBy({ top: (fits ? box.top : Math.min(box.top, main.bottom - bottom + header)) - header });
}

/** Follows one step on the page: finds what to light up, keeps the light on it, and moves on when the visitor has done it. */
export function useSpotlight(step: Step, assetId: string | null, index: number) {
  const cardRef = useRef<HTMLElement>(null);
  const [view, setView] = useState<View>({ lit: null, ring: null, card: null, settled: false, lost: false, working: false });

  useEffect(() => {
    const started = performance.now();
    let lastSeen = started;
    let found = false;
    let shown: HTMLElement | null = null;
    let changed = started;
    let wasWorking = false;
    let last = "";
    let frame = 0;

    const tick = () => {
      const now = performance.now();
      const target = step.light?.(assetId).map((s) => document.querySelector(s)).find((el) => el !== null) ?? null;
      const press = (target && step.press && target.querySelector<HTMLElement>(step.press())) || (target as HTMLElement | null);
      const working = press?.getAttribute("aria-busy") === "true";

      const done = found && (step.done === "pressed" ? wasWorking && !working && press !== null : step.done?.(assetId));
      if (done) {
        progress.write({ step: index + 1, assetId: step.keepsAsset ? assetOnScreen() : assetId });
        return;
      }
      wasWorking ||= working;

      if (target) lastSeen = now;
      if (target && press && !found) {
        found = true;
        shown = press;
        bringIntoView(target, press);
        if (step.todo && !target.closest("[role=dialog]")) press.focus({ preventScroll: true });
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
      const next: View = {
        lit,
        ring,
        card: size && placeCard(lit, { width: size.offsetWidth, height: size.offsetHeight }, { width: document.documentElement.clientWidth, height: window.innerHeight }, ring),
        settled: found && now - started > 500,
        lost: Boolean(step.light) && now - lastSeen > LOST_AFTER,
        working,
      };
      const key = JSON.stringify(next);
      if (key !== last) {
        last = key;
        setView(next);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    cardRef.current?.querySelector<HTMLElement>("[data-tour-next]")?.focus({ preventScroll: true });

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector("[role=dialog]")) progress.write(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey);
    };
  }, [step, assetId, index]);

  return { cardRef, ...view };
}
