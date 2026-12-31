export interface Step {
  part: number;
  title: string;
  text: string;
  /** What to do, for steps that wait for the visitor to act. */
  todo?: string;
  /** Shown while the pressed button is working. */
  waiting?: string;
  /** The label of the button that moves on. Steps without one move on when `done` is true. */
  next?: string;
  /** The role and page to open when a button leads here. */
  open?: { as: string; href: string };
  /** The part of the page to light up. The first selector that matches wins. Steps without one show a card in the middle. */
  light?: (assetId: string | null) => string[];
  /** The control to circle. */
  press?: () => string;
  /** "pressed" means the circled button has finished its work. */
  done?: "pressed" | ((assetId: string | null) => boolean);
  /** Remember the ad on screen when this step ends, so later steps can point at it. */
  keepsAsset?: boolean;
}

export const PARTS = ["Submit", "Review", "Affiliates", "Rates", "Results"];

const tour = (name: string) => `[data-tour="${name}"]`;
const has = (selector: string) => document.querySelector(selector) !== null;
const DIALOG = "[role=dialog]";
const PREVIEW = `${tour("rates-loan")} button[type=submit]`;
export const assetOnScreen = () => /^\/assets\/(CP-\d+)/.exec(window.location.pathname)?.[1] ?? null;

export const STEPS: Step[] = [
  { part: 0, title: "Follow one ad from draft to decision", text: "You'll play each role and click through the real app. It takes about 3 minutes.", next: "Start as Maya, a marketer" },
  {
    part: 0, open: { as: "maya", href: "/submit" }, title: "Start with an ad", text: "You need a loan email approved.",
    todo: "Click \"Fill in an example\".", light: () => [tour("example")],
    done: () => Boolean(document.querySelector<HTMLTextAreaElement>("#body")?.value),
  },
  {
    part: 0, title: "Check it before you send it", text: "Code compares the numbers with today's rates. Claude reads it for misleading claims.",
    todo: "Click \"Check it now\".", waiting: "Claude is reading the ad. This takes a few seconds.", light: () => [tour("check")],
    done: () => has(tour("results")),
  },
  { part: 0, title: "See the problems first", text: "Each one quotes the exact words and suggests a fix.", light: () => [tour("results")], next: "Next" },
  {
    part: 0, title: "Send it to compliance", text: "Normally you'd fix these first. Send it as it is, so you can see how a reviewer handles it.",
    todo: "Click \"Submit for review\".", light: () => [tour("submit")], done: () => assetOnScreen() !== null, keepsAsset: true,
  },

  { part: 1, title: "Now you're Dana, a reviewer", text: "Maya's ad just landed in your queue.", next: "Open the queue" },
  {
    part: 1, open: { as: "dana", href: "/queue" }, title: "Find Maya's ad", text: "The soonest deadline comes first. The score shows how risky each ad is.",
    todo: "Click the ad's name to open it.", light: (id) => [`[data-tour-row="${id}"]`, "[data-tour-row]"], press: () => "a",
    done: () => assetOnScreen() !== null, keepsAsset: true,
  },
  {
    part: 1, title: "Answer a finding", text: "Its number matches the marked words in the ad. Confirm a real problem, or dismiss a false alarm.",
    todo: "Click \"Confirm\".", light: () => ["[data-finding-card][data-status=open]"], press: () => tour("confirm"),
    done: () => has("[data-finding-card][data-status=confirmed]"),
  },
  {
    part: 1, title: "Send it back", text: "\"Approve\" stays off until every serious finding is answered.",
    todo: "Click \"Request changes\".", light: () => [tour("request-changes")], done: () => has(DIALOG),
  },
  {
    part: 1, title: "The message is already written", text: "It comes from the findings you confirmed. Edit it if you like.",
    todo: "Click \"Send\".", light: () => [DIALOG], press: () => tour("send"), done: (id) => assetOnScreen() !== id,
  },
  { part: 1, title: "Maya gets your message", text: "The next version comes back to you. Here's an ad that already did.", next: "Open a version 2" },
  { part: 1, open: { as: "dana", href: "/assets/CP-1005" }, title: "Check only what changed", text: "Each problem is marked as new, still there or fixed, so you don't start over.", light: () => [tour("findings")], next: "Next" },

  {
    part: 2, open: { as: "dana", href: "/affiliates" }, title: "Catch changes after approval", text: "Affiliates are outside websites paid to bring in customers. This is one of their live pages, compared with the ad you approved.",
    todo: "Click \"Scan now\" to check it again.", waiting: "Reading the live page.", light: () => [tour("page-with-issue"), tour("page")], press: () => "button", done: "pressed",
  },

  { part: 3, title: "Now you're Priya, the compliance lead", text: "When a rate changes, ads you already approved can become wrong.", next: "Open the rate sheet" },
  {
    part: 3, open: { as: "priya", href: "/rules?tab=rates" }, title: "Try a rate change", text: "You see the effect before anything is saved.",
    todo: "Change \"Lowest APR\" to 9.49, then click \"Preview the change\".", light: () => [tour("rates-loan")],
    press: () => (has(`${PREVIEW}:not(:disabled)`) ? "button[type=submit]" : "input"), done: () => has(DIALOG),
  },
  {
    part: 3, title: "See which ads it affects", text: "Saving would send these ads back to the queue.",
    todo: "Click \"Cancel\" to leave the rates alone.", light: () => [DIALOG], press: () => tour("cancel-rates"), done: () => !has(DIALOG),
  },

  { part: 4, title: "Last stop: is the team faster?", text: "Every decision feeds the dashboard.", next: "Open the dashboard" },
  { part: 4, open: { as: "priya", href: "/dashboard" }, title: "Speed and quality together", text: "The big number is how many decisions each reviewer makes a week. The one below it shows whether speed is causing mistakes.", light: () => [tour("throughput")], next: "Finish" },
];

export const partStart = (part: number) => STEPS.findIndex((s) => s.part === part);
