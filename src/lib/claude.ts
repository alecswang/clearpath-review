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

/** Now and then an answer arrives cut off, and the client can't read it. Asking again fixes that. It has already retried failed requests itself. */
async function askAgainIfUnreadable<T>(ask: () => Promise<T>): Promise<T> {
  try {
    return await ask();
  } catch (error) {
    if (!(error instanceof Anthropic.AnthropicError) || error instanceof Anthropic.APIError) throw error;
    console.warn("Claude's answer couldn't be read. Asking once more.");
    return ask();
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
    const response = await askAgainIfUnreadable(() => client!.beta.messages.parse({
      model: MODEL,
      max_tokens: input.maxTokens,
      // If a safety filter declines an ad by mistake, the API retries it on another Claude model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: [{ type: "text", text: input.system, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: input.content }],
      output_config: { effort: input.effort, format: betaZodOutputFormat(input.schema) },
    }));
    if (response.stop_reason === "refusal") throw new ClaudeUnavailable("Claude declined to read this one.");
    if (response.stop_reason !== "end_turn" || response.parsed_output == null) {
      throw new ClaudeUnavailable("Claude's answer was incomplete.");
    }
    return { answer: response.parsed_output, model: response.model };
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
