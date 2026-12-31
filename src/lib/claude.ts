import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";

export const MODEL = "claude-opus-5-6";

export const claudeIsConfigured = () => Boolean(process.env.ANTHROPIC_API_KEY);

/** Claude didn't return a usable answer. The message is safe to show. */
export class ClaudeUnavailable extends Error {}

let client: Anthropic | undefined;

type Content = Anthropic.Beta.BetaContentBlockParam[];

function readAnswer<T>(response: Anthropic.Beta.BetaMessage, schema: z.ZodType<T>): T | null {
  const text = response.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
  try {
    return schema.parse(JSON.parse(text));
  } catch {
    return null;
  }
}

/** Asks Claude for an answer in a fixed shape, and throws ClaudeUnavailable if it can't get one. */
export async function askClaude<T>(input: {
  system: string;
  content: Content;
  schema: z.ZodType<T>;
  effort: "low" | "medium" | "high";
  maxTokens: number;
}): Promise<{ answer: T; model: string }> {
  if (!claudeIsConfigured()) throw new ClaudeUnavailable("Claude isn't connected.");
  client ??= new Anthropic({ timeout: 100_000, maxRetries: 1 });

  try {
    // Now and then an answer doesn't fit the format. Asking again fixes that. The client already retries failed requests itself.
    for (let attempt = 1; ; attempt += 1) {
      const response = await client.beta.messages.create({
        model: MODEL,
        max_tokens: input.maxTokens,
        // If a safety filter declines an ad by mistake, the API retries it on another Claude model.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        system: [{ type: "text", text: input.system, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: input.content }],
        output_config: { effort: input.effort, format: betaZodOutputFormat(input.schema) },
      });
      const answer = response.stop_reason === "end_turn" ? readAnswer(response, input.schema) : null;
      if (answer !== null) return { answer, model: response.model };
      console.warn("Claude's answer wasn't usable", {
        attempt,
        stopReason: response.stop_reason,
        details: response.stop_details,
        model: response.model,
        outputTokens: response.usage.output_tokens,
      });
      if (attempt === 3)
        throw new ClaudeUnavailable(
          response.stop_reason === "refusal" ? "Claude declined to read this one." : "Claude's answer was incomplete.",
        );
    }
  } catch (error) {
    if (error instanceof ClaudeUnavailable) throw error;
    console.error("Claude request failed", error);
    if (error instanceof Anthropic.AuthenticationError) throw new ClaudeUnavailable("Claude's API key isn't valid.");
    if (error instanceof Anthropic.RateLimitError) throw new ClaudeUnavailable("Claude is busy.");
    if (error instanceof Anthropic.APIConnectionError) throw new ClaudeUnavailable("Claude couldn't be reached.");
    throw new ClaudeUnavailable("Claude had a problem.");
  }
}

export type UploadMime = "image/png" | "image/jpeg" | "image/webp" | "application/pdf";

export function fileBlock(data: Buffer, mimeType: UploadMime): Content[number] {
  const base64 = data.toString("base64");
  return mimeType === "application/pdf"
    ? { type: "document", source: { type: "base64", media_type: mimeType, data: base64 } }
    : { type: "image", source: { type: "base64", media_type: mimeType, data: base64 } };
}
