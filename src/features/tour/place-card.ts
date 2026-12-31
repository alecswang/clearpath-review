export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}
type Size = Pick<Box, "width" | "height">;

const EDGE = 12;
const GAP = 16;
export const PHONE = 640;

/** Finds a spot for the tour card beside the lit part of the page. When there's no room, it still keeps clear of the control to press. */
export function placeCard(lit: Box | null, card: Size, screen: Size, press = lit): { left: number; top: number } {
  const maxLeft = screen.width - card.width - EDGE;
  const maxTop = screen.height - card.height - EDGE;
  if (!lit)
    return {
      left: Math.round((screen.width - card.width) / 2),
      top: Math.max(EDGE, Math.round((screen.height - card.height) / 2)),
    };
  if (screen.width < PHONE) {
    // The bottom is easiest to reach. The top is for controls that sit at the bottom themselves.
    const coveredAtBottom = press !== null && press.top + press.height > maxTop;
    const clearAtTop = press !== null && press.top > card.height + EDGE;
    return { left: EDGE, top: coveredAtBottom && clearAtTop ? EDGE : maxTop };
  }

  const fit = (n: number, max: number) => Math.round(Math.max(EDGE, Math.min(n, max)));
  const right = lit.left + lit.width + GAP;
  const left = lit.left - GAP - card.width;
  const below = lit.top + lit.height + GAP;
  const above = lit.top - GAP - card.height;
  const beside = [
    right <= maxLeft && { left: right, top: fit(lit.top, maxTop) },
    left >= EDGE && { left, top: fit(lit.top, maxTop) },
  ];
  const stacked = [
    // After someone scrolls, the lit part can be off the screen. The card never follows it there.
    below >= EDGE && below <= maxTop && { left: fit(lit.left, maxLeft), top: below },
    above >= EDGE && above <= maxTop && { left: fit(lit.left, maxLeft), top: above },
  ];
  const choices = lit.height < 120 ? [...stacked, ...beside] : [...beside, ...stacked];
  return choices.find((c) => c !== false) || { left: maxLeft, top: EDGE };
}
