import { rateMentions } from "@/features/precheck/terms";
import { sentenceAt } from "@/features/precheck/text";

/** Puts approved wording where it belongs in the ad, and says what it did. */
export function addWording(copy: string, { id, body }: { id: string; body: string }): { copy: string; did: string } {
  const text = copy.trim();
  // Readers have to see who pays for the ad before they read it.
  if (id === "affiliate-disclosure") return { copy: [body, text].filter(Boolean).join("\n\n"), did: "Added to the top of your copy." };
  if (id === "card-intro") {
    // The full wording takes the place of the line that gave the rate without its terms. Adding it below would leave that line as it was.
    const lines = [...new Map(rateMentions(text).filter((rate) => rate.promotional).map((rate) => sentenceAt(text, rate.start)).map((line) => [line.start, line])).values()];
    if (lines.length) {
      const [first, ...rest] = lines;
      let next = text;
      for (const line of rest.reverse()) next = next.slice(0, line.start) + next.slice(line.end);
      next = next.slice(0, first.start) + body + next.slice(first.end);
      return { copy: next.replace(/ {2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim(), did: `Replaced "${first.quote}"` };
    }
  }
  return { copy: [text, body].filter(Boolean).join("\n\n"), did: "Added to the end of your copy." };
}
