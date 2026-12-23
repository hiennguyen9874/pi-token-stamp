import type { ExtensionAPI, SessionEntry } from "@earendil-works/pi-coding-agent";
import { visibleWidth } from "@earendil-works/pi-tui";
import { describe, expect, it } from "vitest";
import type { TokenStamp } from "../src/data.ts";
import tokenStampExtension from "../src/index.ts";
import { formatStamp, formatTokens, renderStamp } from "../src/render.ts";

const plain = { fg: (_color: string, text: string) => text };
const tagged = { fg: (color: string, text: string) => `<${color}>${text}` };

function setup(mode = "tui") {
  const handlers = new Map<string, (event: unknown, ctx: unknown) => void>();
  const stamps: TokenStamp[] = [];
  const branch: SessionEntry[] = [];
  const ctx = {
    mode,
    contextUsage: { tokens: 45_200 as number | null, contextWindow: 200_000, percent: 22.6 },
    getContextUsage() {
      return this.contextUsage;
    },
    sessionManager: { getBranch: () => branch },
  };
  tokenStampExtension({
    registerEntryRenderer() {},
    on: (name: string, handler: (event: unknown, ctx: unknown) => void) => handlers.set(name, handler),
    appendEntry: (_type: string, data: TokenStamp) => stamps.push(data),
  } as unknown as ExtensionAPI);
  return { ctx, stamps, branch, emit: (name: string, event: object = {}) => handlers.get(name)?.(event, ctx) };
}

const user = (text: string) => ({ role: "user", content: text, timestamp: 1 });
const usage = { input: 1_000, output: 1_200, cacheRead: 40_000, cacheWrite: 3_000, reasoning: 800, totalTokens: 45_200 };
const assistant = (stopReason = "stop", overrides = {}) => ({
  role: "assistant",
  content: [{ type: "text", text: "x".repeat(40) }],
  stopReason,
  usage: { ...usage, ...overrides },
});
const toolResult = { role: "toolResult", content: [{ type: "text", text: "y".repeat(400) }] };

describe("stamping", () => {
  it("stamps a user message once, after Pi has persisted it", () => {
    const t = setup();
    t.emit("message_end", { message: user("a".repeat(40)) });
    expect(t.stamps).toEqual([]);
    t.emit("message_start");
    t.emit("agent_end");
    expect(t.stamps.map((s) => formatStamp(s, false, plain))).toEqual([
      ["context ~45.2k/200k (22.6%) · message ~10"],
    ]);
  });

  it("reports exact provider usage for an assistant message without tools", () => {
    const t = setup();
    t.emit("turn_end", { message: assistant(), toolResults: [] });
    expect(formatStamp(t.stamps[0]!, false, plain)).toEqual(["context 45.2k/200k (22.6%) · message 1.2k"]);
  });

  it("marks the context as estimated once tool results follow", () => {
    const t = setup();
    t.emit("turn_end", { message: assistant("toolUse"), toolResults: [toolResult, toolResult] });
    expect(formatStamp(t.stamps[0]!, false, plain)).toEqual([
      "context ~45.2k/200k (22.6%) · message 1.2k · 2 tool results ~200",
    ]);
  });

  it("estimates an aborted message instead of trusting its usage", () => {
    const t = setup();
    t.emit("turn_end", { message: assistant("aborted"), toolResults: [] });
    expect(t.stamps[0]!.message).toEqual({ tokens: 10, estimated: true });
    expect(t.stamps[0]!.context?.estimated).toBe(true);
  });

  it("adds the request breakdown and session total when expanded", () => {
    const t = setup();
    t.branch.push(
      { type: "message", message: assistant() } as unknown as SessionEntry,
      { type: "message", message: toolResult } as unknown as SessionEntry,
      { type: "compaction", usage: { ...usage } } as unknown as SessionEntry,
    );
    t.emit("turn_end", { message: assistant(), toolResults: [] });
    expect(formatStamp(t.stamps[0]!, true, plain).slice(1)).toEqual([
      "input 1k · cache read 40k · cache write 3k · output 1.2k (reasoning 800)",
      "session total 90.4k",
    ]);
  });

  it("writes nothing outside the TUI", () => {
    const t = setup("print");
    t.emit("message_end", { message: user("hi") });
    t.emit("message_start");
    t.emit("turn_end", { message: assistant(), toolResults: [] });
    expect(t.stamps).toEqual([]);
  });
});

describe("rendering", () => {
  const stamp = (tokens: number | null): TokenStamp => ({
    version: 1,
    role: "assistant",
    message: { tokens: 5, estimated: false },
    context: { tokens, window: 100, estimated: false },
  });

  it("shows an unknown context after compaction", () => {
    expect(formatStamp(stamp(null), false, plain)).toEqual(["context ?/100 · message 5"]);
  });

  it.each([
    [70, "dim"],
    [71, "warning"],
    [91, "error"],
  ])("colors %i%% as %s", (tokens, color) => {
    expect(formatStamp(stamp(tokens), false, tagged)[0]).toContain(`<${color}>(${tokens}.0%)`);
  });

  it.each([
    [999, "999"],
    [1_000, "1k"],
    [45_230, "45.2k"],
    [999_949, "999.9k"],
    [999_950, "1M"],
    [1_250_000, "1.3M"],
  ])("formats %i as %s", (count, text) => {
    expect(formatTokens(count)).toBe(text);
  });

  it("right-aligns and never exceeds the terminal width", () => {
    const component = renderStamp({ data: stamp(50) } as never, { expanded: false } as never, plain as never)!;
    expect(component.render(60)[0]).toMatch(/^ +context 50\/100 \(50\.0%\) · message 5$/);
    for (const width of [1, 7, 20, 60]) {
      for (const line of component.render(width)) expect(visibleWidth(line)).toBeLessThanOrEqual(width);
    }
  });
});
