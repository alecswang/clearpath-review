import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { askClaude, ClaudeUnavailable } from "./claude";

// The client keeps the fetch it was made with, so every test shares this one.
const fetch = vi.hoisted(() => {
  const f = vi.fn();
  globalThis.fetch = f as typeof globalThis.fetch;
  return f;
});
const reply = (text: string, stop_reason = "end_turn") =>
  Response.json({
    id: "msg_1",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-6",
    content: [{ type: "text", text }],
    stop_reason,
    stop_sequence: null,
    usage: { input_tokens: 1, output_tokens: 1 },
  });
const ask = () =>
  askClaude({
    system: "s",
    content: [{ type: "text", text: "t" }],
    schema: z.object({ ok: z.boolean() }),
    effort: "low",
    maxTokens: 100,
  });

describe("askClaude", () => {
  beforeEach(() => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test");
    vi.spyOn(console, "warn").mockReturnValue();
    vi.spyOn(console, "error").mockReturnValue();
  });
  afterEach(() => {
    fetch.mockReset();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("asks again when an answer is cut off", async () => {
    fetch
      .mockResolvedValueOnce(reply('{"ok": tr', "schema_enforcement_failed"))
      .mockResolvedValueOnce(reply('{"ok": true}'));
    expect((await ask()).answer).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("gives up after a third unreadable answer", async () => {
    fetch.mockImplementation(async () => reply('{"ok": tr'));
    await expect(ask()).rejects.toThrow(ClaudeUnavailable);
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it("says so when Claude declines, even partway through an answer", async () => {
    fetch.mockImplementation(async () => reply('{"ok": tr', "refusal"));
    await expect(ask()).rejects.toThrow("Claude declined to read this one.");
  });
  it("doesn't repeat a failed sign-in", async () => {
    fetch.mockImplementation(async () =>
      Response.json({ type: "error", error: { type: "authentication_error", message: "no" } }, { status: 401 }),
    );
    await expect(ask()).rejects.toThrow("API key isn't valid");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
