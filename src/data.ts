import { estimateTokens, type ExtensionContext, type SessionEntry, type TurnEndEvent } from "@earendil-works/pi-coding-agent";

export const ENTRY_TYPE = "pi-token-stamp";

/** A token count; `estimated` marks Pi's chars/4 heuristic as opposed to provider-reported usage. */
export interface TokenCount {
  tokens: number;
  estimated: boolean;
}

export interface TokenStamp {
  version: 1;
  role: "user" | "assistant";
  /** Tokens this message added: provider-reported output for assistants, an estimate for users. */
  message: TokenCount;
  /** Context size at this row. Absent without a model; `tokens` is null when unknown after compaction. */
  context?: { tokens: number | null; window: number; estimated: boolean };
  /** Tool results of the same turn; always estimated. */
  toolResults?: { count: number; tokens: number };
  /** Provider-reported usage of the request that produced an assistant message. */
  request?: { input: number; output: number; cacheRead: number; cacheWrite: number; reasoning?: number };
  /** Every token processed on this branch so far, counting re-sent context once per request. */
  sessionTokens?: number;
}

type AgentMessage = TurnEndEvent["message"];
type AssistantMessage = Extract<AgentMessage, { role: "assistant" }>;
type UserMessage = Extract<AgentMessage, { role: "user" }>;
type Usage = AssistantMessage["usage"];

export function createUserStamp(message: UserMessage, ctx: ExtensionContext): TokenStamp {
  return {
    version: 1,
    role: "user",
    message: { tokens: estimateTokens(message), estimated: true },
    ...contextOf(ctx, true),
  };
}

export function createAssistantStamp(
  message: AssistantMessage,
  toolResults: TurnEndEvent["toolResults"],
  ctx: ExtensionContext,
): TokenStamp {
  const { usage } = message;
  const total = totalTokens(usage);
  // Pi does not trust usage from failed responses when it computes context size either.
  const reported = total > 0 && message.stopReason !== "error" && message.stopReason !== "aborted";
  const sessionTokens = sumSessionTokens(ctx.sessionManager.getBranch());
  return {
    version: 1,
    role: "assistant",
    message: reported
      ? { tokens: usage.output, estimated: false }
      : { tokens: estimateTokens(message), estimated: true },
    ...contextOf(ctx, !reported || toolResults.length > 0),
    ...(toolResults.length > 0 && {
      toolResults: {
        count: toolResults.length,
        tokens: toolResults.reduce((sum, result) => sum + estimateTokens(result), 0),
      },
    }),
    ...(total > 0 && {
      request: {
        input: usage.input,
        output: usage.output,
        cacheRead: usage.cacheRead,
        cacheWrite: usage.cacheWrite,
        ...(usage.reasoning !== undefined && { reasoning: usage.reasoning }),
      },
    }),
    ...(sessionTokens > 0 && { sessionTokens }),
  };
}

function contextOf(ctx: ExtensionContext, estimated: boolean): Pick<TokenStamp, "context"> {
  const usage = ctx.getContextUsage();
  return usage ? { context: { tokens: usage.tokens, window: usage.contextWindow, estimated } } : {};
}

function totalTokens(usage: Usage): number {
  return usage.input + usage.output + usage.cacheRead + usage.cacheWrite;
}

function sumSessionTokens(entries: readonly SessionEntry[]): number {
  let sum = 0;
  for (const entry of entries) {
    const usage = usageOf(entry);
    if (usage) sum += totalTokens(usage);
  }
  return sum;
}

function usageOf(entry: SessionEntry): Usage | undefined {
  switch (entry.type) {
    case "message":
      return entry.message.role === "assistant" || entry.message.role === "toolResult"
        ? entry.message.usage
        : undefined;
    case "usage":
    case "compaction":
    case "branch_summary":
      return entry.usage;
    default:
      return undefined;
  }
}
