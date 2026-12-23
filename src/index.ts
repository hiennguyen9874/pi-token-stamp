import type { ExtensionAPI, ExtensionContext, MessageEndEvent } from "@earendil-works/pi-coding-agent";
import { createAssistantStamp, createUserStamp, ENTRY_TYPE, type TokenStamp } from "./data.ts";
import { renderStamp } from "./render.ts";

type UserMessage = Extract<MessageEndEvent["message"], { role: "user" }>;

export default function tokenStampExtension(pi: ExtensionAPI): void {
  pi.registerEntryRenderer<TokenStamp>(ENTRY_TYPE, renderStamp);

  // Pi persists a user message only after message_end, so its stamp waits for the next event.
  let pendingUser: UserMessage | undefined;

  const flushUser = (ctx: ExtensionContext): void => {
    if (!pendingUser) return;
    const message = pendingUser;
    pendingUser = undefined;
    pi.appendEntry(ENTRY_TYPE, createUserStamp(message, ctx));
  };

  pi.on("message_end", (event, ctx) => {
    if (ctx.mode === "tui" && event.message.role === "user") pendingUser = event.message;
  });

  pi.on("message_start", (_event, ctx) => flushUser(ctx));
  pi.on("agent_end", (_event, ctx) => flushUser(ctx));

  // An entry appended between a tool call and its results would split the tool block,
  // so assistant messages are stamped once the whole turn is persisted.
  pi.on("turn_end", (event, ctx) => {
    if (ctx.mode !== "tui" || event.message.role !== "assistant") return;
    pi.appendEntry(ENTRY_TYPE, createAssistantStamp(event.message, event.toolResults, ctx));
  });
}
