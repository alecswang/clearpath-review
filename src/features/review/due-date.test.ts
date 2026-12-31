import { describe, expect, it } from "vitest";
import { dueDate, isRush, STARTING_TIMES } from "./due-date";

// A Monday morning in Pacific time.
const monday = new Date("2027-01-11T17:00:00Z");

describe("dueDate", () => {
  it("gives a normal review three business days", () =>
    expect(dueDate(monday, "2027-02-01", STARTING_TIMES)).toEqual(new Date("2027-01-14T17:00:00Z")));
  it("moves up to the morning before a close launch", () =>
    expect(dueDate(monday, "2027-01-14", STARTING_TIMES)).toEqual(new Date("2027-01-13T16:00:00Z")));
  it("always leaves the reviewer some time", () =>
    expect(dueDate(monday, "2027-01-11", STARTING_TIMES)).toEqual(new Date("2027-01-11T21:00:00Z")));
  it("follows the times the lead set", () =>
    expect(dueDate(monday, null, { ...STARTING_TIMES, reviewDays: 5 })).toEqual(new Date("2027-01-18T17:00:00Z")));
});

describe("isRush", () => {
  it("is true only when a normal review wouldn't fit", () => {
    expect(isRush("2027-01-14", 3, monday)).toBe(true);
    expect(isRush("2027-01-20", 3, monday)).toBe(false);
    expect(isRush("2027-01-14", 1, monday)).toBe(false);
  });
});
