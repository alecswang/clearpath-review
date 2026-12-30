import { describe, expect, it } from "vitest";
import { STARTING_RATES, STARTING_RULES } from "@/features/rules/rulebook";
import { htmlToText, isPublicAddress, parsePublicUrl } from "@/lib/safe-fetch";
import { comparePage } from "./compare-page";

const context = { product: "loan" as const, channel: "landing_page" as const, audience: "general" as const, isAffiliate: true };
const approved = "Check your rate in minutes. Not all applicants will be approved. We may earn a commission if you apply through our link.";
const compare = (page: string) => comparePage(page, approved, context, STARTING_RULES, STARTING_RATES.loan);

describe("comparePage", () => {
  it("ignores the rest of the page", () => {
    expect(compare(`Home  About  Contact\n\nCheck your  rate in minutes!\nNot all applicants will be approved.\nWe may earn a commission if you apply through our link.\n\u00a9 LoanScout`).matches).toBe(true);
  });
  it("reports removed sentences and new problems", () => {
    const result = compare("Guaranteed approval! Check your rate in minutes. We may earn a commission if you apply through our link.");
    expect(result.matches).toBe(false);
    expect(result.missing).toEqual(["Not all applicants will be approved."]);
    expect(result.violations.map((v) => v.ruleId)).toEqual(["ALL-GUARANTEE"]);
  });
});

describe("page addresses", () => {
  it("refuses private and odd addresses", () => {
    for (const url of ["http://127.0.0.1/", "http://localhost/", "http://169.254.169.254/latest", "http://10.0.0.5/", "http://[::1]/", "http://[::ffff:127.0.0.1]/", "http://2130706433/", "file:///etc/passwd", "https://user:pw@example.com/", "https://example.com:8080/", "http://db.internal/"]) {
      expect(() => parsePublicUrl(url), url).toThrow();
    }
    expect(parsePublicUrl("https://example.com/offer").hostname).toBe("example.com");
  });
  it("knows which addresses are public", () => {
    expect(isPublicAddress("8.8.8.8")).toBe(true);
    expect(isPublicAddress("192.168.1.1")).toBe(false);
    expect(isPublicAddress("::ffff:10.0.0.1")).toBe(false);
  });
});

describe("htmlToText", () => {
  it("keeps visible words and drops scripts, comments and tags", () => {
    expect(htmlToText("<head><title>x</title></head><h1>Low&nbsp;rates</h1><!-- hi --><script>bad()</script><p>8.99% &amp; up</p>")).toBe("Low rates\n\n8.99% & up");
  });
});
