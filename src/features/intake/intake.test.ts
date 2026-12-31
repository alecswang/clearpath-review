import { describe, expect, it } from "vitest";
import { addDays, toDateString } from "@/lib/dates";
import { parseTracker as parse, readCsvBytes } from "./csv";
import { detectFileType, newAsset } from "./validation";

const parseTracker = (file: string) => parse(file, 3);
const soon = toDateString(addDays(new Date(), 10));
const header = "title,product,channel,audience,launch_date,copy";

describe("newAsset", () => {
  const valid = {
    title: "Spring email",
    product: "loan",
    channel: "email",
    audience: "general",
    launchDate: soon,
    rushReason: null,
    duration: "once",
    body: "Check your rate today.",
    sourceUrl: null,
    uploadId: null,
  };
  it("accepts a complete asset", () => expect(newAsset.safeParse(valid).success).toBe(true));
  it("refuses impossible and past dates", () => {
    expect(newAsset.safeParse({ ...valid, launchDate: "2027-02-30" }).success).toBe(false);
    expect(newAsset.safeParse({ ...valid, launchDate: "2020-01-01" }).success).toBe(false);
  });
});

describe("parseTracker", () => {
  it("never shortens an ad that has commas or quotation marks out of place", () => {
    const { rows } = parseTracker(
      `${header}\nRates,loan,email,general,${soon},Loans from 8.99% APR, guaranteed approval for all.`,
    );
    expect(rows[0].asset).toBeNull();
    expect(rows[0].problems[0]).toContain("quotation marks");
    expect(
      parseTracker(
        `${header}\nA one,loan,email,general,${soon},"Check your rate.\nB two,loan,email,general,${soon},Check your rate.`,
      ).error,
    ).toContain("Row 2");
  });
  it("reads labels, Excel dates and quoted commas", () => {
    const [y, m, d] = soon.split("-");
    const { rows } = parseTracker(
      `${header}\nSpring card,Credit card,Landing page,General public,${Number(m)}/${Number(d)}/${y},"Earn cash back, every day."`,
    );
    expect(rows[0].problems).toEqual([]);
    expect(rows[0].asset).toMatchObject({
      product: "card",
      channel: "landing_page",
      launchDate: soon,
      body: "Earn cash back, every day.",
    });
  });
  it("keeps good rows when another row is bad", () => {
    const { rows } = parseTracker(
      `${header}\nGood one,loan,email,general,${soon},Check your rate today.\nBad one,boat,email,general,${soon},Check your rate today.`,
    );
    expect(rows.map((r) => r.problems.length)).toEqual([0, 1]);
    expect(rows[1].line).toBe(3);
  });
  it("fills in one time or ongoing from the channel unless the file says", () => {
    const { rows } = parseTracker(
      `${header},one_time_or_ongoing\nA one,loan,email,general,${soon},Check your rate today.,\nB two,loan,landing page,general,${soon},Check your rate today.,\nC three,loan,email,general,${soon},Check your rate today.,Ongoing`,
    );
    expect(rows.map((r) => r.asset?.duration)).toEqual(["once", "ongoing", "ongoing"]);
  });
  it("asks why a row that launches tomorrow can't wait", () => {
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    const { rows } = parseTracker(
      `${header},why_it_cant_wait\nA one,loan,email,general,${tomorrow},Check your rate today.,\nB two,loan,email,general,${tomorrow},Check your rate today.,The storm hits Friday.`,
    );
    expect(rows.map((r) => r.asset?.rushReason)).toEqual([undefined, "The storm hits Friday."]);
    expect(rows[0].problems[0]).toContain("why_it_cant_wait");
  });
  it("names missing columns", () => expect(parseTracker("title,copy\na,b").error).toContain("product"));
});

describe("detectFileType", () => {
  it("goes by content, not by name", () => {
    expect(detectFileType(new TextEncoder().encode("%PDF-1.7"))).toBe("application/pdf");
    expect(detectFileType(new TextEncoder().encode("<html><script>"))).toBeNull();
  });
});

describe("readCsvBytes", () => {
  it("reads files saved in either encoding", () => {
    expect(readCsvBytes(new TextEncoder().encode("don\u2019t \u2013 wait").buffer as ArrayBuffer)).toBe(
      "don\u2019t \u2013 wait",
    );
    expect(readCsvBytes(new Uint8Array([100, 111, 110, 0x92, 116, 32, 0x96]).buffer)).not.toContain("\ufffd");
  });
});
