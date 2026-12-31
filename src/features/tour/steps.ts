import { SECOND_VERSION } from "./second-version";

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
  /** Counts as done even if its control never showed up, because the work was finished earlier. */
  skippable?: boolean;
  /** The light is on a dialog. Closing it without finishing returns to the step before. */
  dialog?: boolean;
  /** Everything in the light can be clicked, not only the circled control. */
  free?: boolean;
  /** How many steps "Back" goes, when the one before can't be repeated. */
  back?: number;
  /** The last card. */
  finish?: boolean;
  /** Remember the ad on screen when this step ends, so later steps can point at it. */
  keepsAsset?: boolean;
}

export const PARTS = ["Submit", "Review", "Live ads", "Rates", "Results"];

const tour = (name: string) => `[data-tour="${name}"]`;
const has = (selector: string) => document.querySelector(selector) !== null;
const DIALOG = "[role=dialog]";
const PREVIEW = `${tour("rates-loan")} button[type=submit]`;
export const assetOnScreen = () => /^\/assets\/(CP-\d+)/.exec(window.location.pathname)?.[1] ?? null;

export const STEPS: Step[] = [
  {
    part: 0,
    title: "Follow one ad from draft to decision",
    text: "You'll play each role and click through the real app. It takes about 3 minutes.",
    next: "Start as Maya, a marketer",
  },
  {
    part: 0,
    open: { as: "maya", href: "/submit" },
    skippable: true,
    title: "Start with an ad",
    text: "You need a loan email approved.",
    todo: 'Click "Fill in an example".',
    light: () => [tour("example")],
    done: () => Boolean(document.querySelector<HTMLTextAreaElement>("#body")?.value),
  },
  {
    part: 0,
    skippable: true,
    back: 2,
    title: "Check it before you send it",
    text: "Code compares the numbers with today's rates. Claude reads it for misleading claims.",
    todo: 'Click "Check it now".',
    waiting: "Claude is reading the ad. This takes a few seconds.",
    light: () => [tour("check")],
    done: () => has(tour("results")),
  },
  {
    part: 0,
    back: 3,
    title: "See the problems first",
    text: "Each one quotes the exact words and suggests a fix.",
    light: () => [tour("results")],
    next: "Next",
  },
  {
    part: 0,
    title: "Send it to compliance",
    text: "Normally you'd fix these first. Send it as it is, so you can see how a reviewer handles it.",
    todo: 'Click "Submit for review".',
    light: () => [tour("submit")],
    done: () => assetOnScreen() !== null,
    keepsAsset: true,
  },

  {
    part: 1,
    back: 5,
    title: "Now you're Dana, a reviewer",
    text: "The ad is waiting in the queue.",
    next: "Open the queue",
  },
  {
    part: 1,
    open: { as: "dana", href: "/queue" },
    title: "Pick the next ad",
    text: "The soonest deadline comes first. The score shows how risky each ad is.",
    todo: "Click the ad's name to open it.",
    light: (id) => [`[data-tour-row="${id}"]`, "[data-tour-row]"],
    press: () => "a",
    done: () => assetOnScreen() !== null,
    keepsAsset: true,
  },
  {
    part: 1,
    skippable: true,
    title: "Answer a finding",
    text: "Its number matches the marked words in the ad. Confirm it when it's a real problem.",
    todo: 'Click "Confirm".',
    light: () => ["[data-finding-card][data-status=open]"],
    press: () => tour("confirm"),
    done: () =>
      has(tour("findings")) &&
      (has("[data-finding-card][data-status=confirmed]") || !has("[data-finding-card][data-status=open]")),
  },
  {
    part: 1,
    back: 2,
    title: "Send it back",
    text: '"Approve" stays off until every serious finding is answered.',
    todo: 'Click "Request changes".',
    light: () => [tour("request-changes")],
    done: () => has(DIALOG),
  },
  {
    part: 1,
    dialog: true,
    free: true,
    title: "The message is already written",
    text: "It comes from the findings you confirmed. Edit it if you like.",
    todo: 'Click "Send".',
    light: () => [DIALOG],
    press: () => tour("send"),
    done: (id) => assetOnScreen() !== id,
  },
  {
    part: 1,
    back: 5,
    title: "Maya gets your message",
    text: "The next version comes back to you. Here's an ad that already did.",
    next: "Open a version 2",
  },
  {
    part: 1,
    open: { as: "dana", href: SECOND_VERSION },
    title: "Check only what changed",
    text: "Each problem is marked as new, still there or fixed, so you don't start over.",
    light: () => [tour("findings")],
    next: "Next",
  },

  {
    part: 2,
    open: { as: "dana", href: "/live-ads" },
    title: "Catch changes after approval",
    text: "Affiliates are outside websites paid to bring in customers. This is one of their live pages, compared with the ad you approved.",
    todo: 'Click "Check now" to check it again.',
    waiting: "Reading the live page.",
    light: () => [`${tour("page-with-issue")} ${tour("page-top")}`, tour("page-top")],
    press: () => "button",
    done: "pressed",
  },

  {
    part: 3,
    title: "Now you're Priya, the compliance lead",
    text: "When a rate changes, ads you already approved can become wrong.",
    next: "Open the rate sheet",
  },
  {
    part: 3,
    open: { as: "priya", href: "/rules?tab=rates" },
    free: true,
    title: "Try a rate change",
    text: "You see the effect before anything is saved.",
    todo: 'Raise "Lowest APR" a little, then click "Preview the change".',
    light: () => [tour("rates-loan")],
    press: () => (has(`${PREVIEW}:not(:disabled)`) ? "button[type=submit]" : "input"),
    done: () => has(DIALOG),
  },
  {
    part: 3,
    dialog: true,
    title: "See which ads it affects",
    text: "Saving would send these ads back to the queue.",
    todo: 'Click "Cancel" to leave the rates alone.',
    light: () => [DIALOG],
    press: () => tour("cancel-rates"),
    done: () => !has(DIALOG),
  },

  {
    part: 4,
    back: 2,
    title: "Last stop: is the team faster?",
    text: "Every decision feeds the dashboard.",
    next: "Open the dashboard",
  },
  {
    part: 4,
    open: { as: "priya", href: "/dashboard" },
    title: "Speed and quality together",
    text: "The big number is how many decisions each reviewer makes a week. The one below it shows whether speed is causing mistakes.",
    light: () => [tour("throughput")],
    next: "Finish",
  },
  {
    part: 4,
    finish: true,
    title: "Nice work, you finished the tour!",
    text: "You've seen the whole path: check an ad, review it, watch it after launch and measure the team. Now try it your own way.",
    next: "Explore the app",
  },
];

export const partStart = (part: number) => STEPS.findIndex((s) => s.part === part);

/** The nearest step at or before this one that knows how to open its page. */
export const reopenStep = (index: number) => {
  for (let i = index; i > 0; i -= 1) if (STEPS[i].open) return i;
  return 0;
};

/** Who the visitor is signed in as during a step. */
export const roleAt = (index: number) => STEPS[reopenStep(index)].open?.as;
