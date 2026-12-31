import { describe, expect, it } from "vitest";
import { STARTING_RATES, STARTING_RULES } from "@/features/rules/rulebook";
import { htmlToText, isPublicAddress, parsePublicUrl } from "@/lib/safe-fetch";
import { comparePage, issueKey, sideBySide, stillShows } from "./compare-page";

const context = {
  product: "loan" as const,
  channel: "landing_page" as const,
  audience: "general" as const,
  isAffiliate: true,
};
const approved =
  "Check your rate in minutes. Not all applicants will be approved. We may earn a commission if you apply through our link.";
const compare = (page: string) => comparePage(page, approved, context, STARTING_RULES, STARTING_RATES.loan);

describe("comparePage", () => {
  it("ignores the rest of the page", () => {
    expect(
      compare(
        `Home  About  Contact\n\nCheck your  rate in minutes!\nNot all applicants will be approved.\nWe may earn a commission if you apply through our link.\n\u00a9 LoanScout`,
      ).matches,
    ).toBe(true);
  });
  it("doesn't mistake a different sentence for the approved one", () => {
    const differs = (page: string, copy: string) =>
      comparePage(page, copy, context, STARTING_RULES, STARTING_RATES.loan).missing;
    expect(differs("29.99% APR for qualified borrowers.", "9.99% APR for qualified borrowers.")).toHaveLength(1);
    expect(differs("No Approval required.", "Approval required.")).toHaveLength(1);
    expect(differs("Approval required for some loans.", "Approval required.")).toHaveLength(1);
    expect(differs("Today: \u201cApproval required\u201d | Menu", "Approval required.")).toEqual([]);
  });
  it("reads a very long page in a few seconds", () => {
    const start = Date.now();
    compare("Personal loans from 8.99% APR for you. ".repeat(38_000));
    expect(Date.now() - start).toBeLessThan(5_000);
  });
  it("flags a rate that went out of date after the approval", () => {
    const copy = "Personal loans from 8.99% APR.";
    const rates = { ...STARTING_RATES.loan, aprMin: 9.49 };
    expect(
      comparePage(copy, copy, context, STARTING_RULES, rates, STARTING_RATES.loan).violations.map((v) => v.ruleId),
    ).toContain("ALL-RATE-SHEET");
    expect(comparePage(copy, copy, context, STARTING_RULES, STARTING_RATES.loan).violations).toEqual([]);
  });
  it("reports removed sentences and new problems", () => {
    const result = compare(
      "Guaranteed approval! Check your rate in minutes. We may earn a commission if you apply through our link.",
    );
    expect(result.matches).toBe(false);
    expect(result.missing).toEqual(["Not all applicants will be approved."]);
    expect(result.violations.map((v) => v.ruleId)).toEqual(["ALL-GUARANTEE"]);
  });
});

describe("sideBySide", () => {
  it("marks what's gone and what's new, without the menus around the ad", () => {
    const page =
      "Home  About\nCheck your rate in minutes!\nGuaranteed approval for all.\nWe may earn a commission if you apply through our link.\n\u00a9 LoanScout";
    const { missing, violations } = compare(page);
    const result = sideBySide(page, approved, missing, violations);
    expect(result.approved.filter((l) => l.differs).map((l) => l.text)).toEqual([
      "Not all applicants will be approved.",
    ]);
    expect(result.page).toEqual([
      { text: "Check your rate in minutes!", differs: false },
      { text: "Guaranteed approval for all.", differs: true },
      { text: "We may earn a commission if you apply through our link.", differs: false },
    ]);
  });
  it("shows nothing from a page that has none of the ad", () => {
    expect(sideBySide("Home About", approved, [approved], []).page).toEqual([]);
  });
});

describe("issueKey", () => {
  const key = (page: string) => {
    const { missing, violations } = compare(page);
    return issueKey({ kind: "changed", summary: "", missing, violations, liveText: page }, approved);
  };
  const paid = "We may earn a commission if you apply through our link.";
  it("changes when the page says something new in the same place", () => {
    const first = key(`Menu\n${paid}\nCheck your rate in minutes.\nSome applicants will be approved.\nFooter`);
    expect(key(`Menu\n${paid}\nCheck your rate in minutes.\nMost applicants will be approved.\nFooter`)).not.toBe(
      first,
    );
    expect(key(`Menu\n${paid}\nCheck your rate in minutes.\nWe love you all.\nFooter`)).not.toBe(first);
    expect(
      key(
        `Other menu\nToday\nNews\n${paid}\nCheck your rate in minutes.\nSome applicants will be approved.\nFooter`.replace(
          "Other menu\nToday\nNews",
          "News today\nMenu",
        ),
      ),
    ).toBe(first);
  });
});

describe("stillShows", () => {
  it("doesn't count standard wording as the ad", () => {
    const standard = [
      "We may earn a commission if you apply through our link.",
      "Not all applicants will be approved.",
    ];
    expect(stillShows(approved, ["Check your rate in minutes."], standard)).toBe(false);
    expect(stillShows(approved, ["Not all applicants will be approved."], standard)).toBe(true);
    expect(stillShows(standard[0], [], standard)).toBe(true);
  });
});

describe("page addresses", () => {
  it("refuses private and odd addresses", () => {
    for (const url of [
      "http://127.0.0.1/",
      "http://localhost/",
      "http://169.254.169.254/latest",
      "http://10.0.0.5/",
      "http://[::1]/",
      "http://[::ffff:127.0.0.1]/",
      "http://2130706433/",
      "file:///etc/passwd",
      "https://user:pw@example.com/",
      "https://example.com:8080/",
      "http://db.internal/",
    ]) {
      expect(() => parsePublicUrl(url), url).toThrow();
    }
    expect(parsePublicUrl("https://example.com/offer").hostname).toBe("example.com");
    expect(parsePublicUrl("example.com/offer").href).toBe("https://example.com/offer");
  });
  it("knows which addresses are public", () => {
    expect(isPublicAddress("8.8.8.8")).toBe(true);
    expect(isPublicAddress("192.168.1.1")).toBe(false);
    expect(isPublicAddress("::ffff:10.0.0.1")).toBe(false);
  });
});

describe("htmlToText", () => {
  it("keeps visible words and drops scripts, comments and tags", () => {
    expect(
      htmlToText(
        "<head><title>x</title></head><h1>Low&nbsp;rates</h1><!-- hi --><script>bad()</script><p>8.99% &amp; up</p>",
      ),
    ).toBe("Low rates\n\n8.99% & up");
  });
  it("keeps what follows a hidden element that was never closed", () => {
    expect(htmlToText('<ul><li style="display:none">hidden<li>shown</ul><p>Guaranteed approval!</p>')).toBe(
      "shown\n\nGuaranteed approval!",
    );
    expect(htmlToText("<p hidden>x<p>Shown</p>")).toBe("Shown");
    expect(htmlToText("<svg/><p>Guaranteed approval</p><svg></svg>")).toBe("Guaranteed approval");
  });
  it("follows styles the way a browser does", () => {
    expect(htmlToText('<div data-x="a>b" style="display:none">Paid ad</div>Apply')).toBe("Apply");
    expect(htmlToText('<div style="font-size:0">gap<p style="font-size:16px">Paid ad</p></div>')).toBe("Paid ad");
    expect(htmlToText("<p>8<sup>.99</sup>% APR</p>")).toBe("8.99% APR");
  });
  it("reads broken pages quickly", () => {
    const start = Date.now();
    for (const piece of ["<", "<a", "<aaaa", "<!--", "<svg ", "<div>", "&"]) {
      try {
        htmlToText(piece.repeat(Math.floor(1_500_000 / piece.length)));
      } catch (error) {
        expect((error as Error).message).toContain("can't be read");
      }
    }
    expect(Date.now() - start).toBeLessThan(5_000);
  });
  it("drops words a visitor can't see", () => {
    const page = (style: string) =>
      htmlToText(`<p>Low rates</p><div ${style}><div>Paid ad</div> Terms apply</div><p>Apply</p>`);
    for (const hidden of [
      'style="display:none"',
      "style='color:red; visibility: hidden'",
      'style="font-size:0"',
      'style="opacity:0;"',
      "hidden",
      'class="x" hidden=""',
    ])
      expect(page(hidden)).toBe("Low rates\n\nApply");
    for (const shown of [
      'style="display:block"',
      'style="opacity:0.9"',
      'style="font-size:0.8rem"',
      'class="hidden-xs"',
      'aria-hidden="true"',
      'data-hidden="1"',
    ])
      expect(page(shown)).toContain("Paid ad");
  });
});
