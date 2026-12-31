import { describe, expect, it } from "vitest";
import { placeCard, type Box } from "./place-card";

const screen = { width: 1440, height: 900 };
const card = { width: 340, height: 200 };
const overlaps = (at: { left: number; top: number }, box: Box, size = card) =>
  at.left < box.left + box.width &&
  at.left + size.width > box.left &&
  at.top < box.top + box.height &&
  at.top + size.height > box.top;

describe("placeCard", () => {
  it.each<[string, Box]>([
    ["a button near the bottom", { left: 700, top: 840, width: 140, height: 40 }],
    ["a button in the corner", { left: 1290, top: 850, width: 140, height: 40 }],
    ["a tall panel on the right", { left: 850, top: 100, width: 560, height: 760 }],
    ["a wide row", { left: 30, top: 300, width: 1380, height: 70 }],
    ["a small dialog", { left: 464, top: 250, width: 512, height: 400 }],
  ])("doesn't cover %s", (_, box) => {
    const at = placeCard(box, card, screen);
    expect(overlaps(at, box)).toBe(false);
    expect(at.left).toBeGreaterThanOrEqual(0);
    expect(at.top).toBeGreaterThanOrEqual(0);
    expect(at.left + card.width).toBeLessThanOrEqual(screen.width);
    expect(at.top + card.height).toBeLessThanOrEqual(screen.height);
  });

  it.each([-900, -300, -60, 850, 1000, 2000])("stays on the screen when the lit part is scrolled to %i", (top) => {
    for (const height of [40, 400]) {
      const at = placeCard({ left: 30, top, width: 1380, height }, card, screen);
      expect(at.top).toBeGreaterThanOrEqual(0);
      expect(at.top + card.height).toBeLessThanOrEqual(screen.height);
    }
  });

  it("keeps clear of the buttons at the bottom of a dialog too wide to sit beside", () => {
    const dialog = { left: 256, top: 60, width: 768, height: 600 };
    const at = placeCard(dialog, card, { width: 1280, height: 720 });
    expect(at.top + card.height).toBeLessThan(dialog.top + dialog.height - 80);
  });

  it("sits in the middle when nothing is lit", () => {
    expect(placeCard(null, card, screen)).toEqual({ left: 550, top: 350 });
  });

  it("goes to the other half of a phone screen", () => {
    const phone = { width: 390, height: 800 };
    const small = { width: 366, height: 200 };
    expect(placeCard({ left: 20, top: 100, width: 300, height: 44 }, small, phone).top).toBe(588);
    expect(placeCard({ left: 20, top: 700, width: 300, height: 44 }, small, phone).top).toBe(12);
  });

  it("keeps clear of the control inside a dialog that fills a phone screen", () => {
    const send = { left: 288, top: 576, width: 74, height: 48 };
    expect(
      placeCard(
        { left: 6, top: 120, width: 378, height: 540 },
        { width: 344, height: 240 },
        { width: 390, height: 780 },
        send,
      ).top,
    ).toBe(12);
  });
});
