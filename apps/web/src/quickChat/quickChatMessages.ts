import type { OrchestrationV2ProjectedTurnItem } from "@t3tools/contracts/orchestrationV2";
import { ATTACHMENT_ONLY_BOOTSTRAP_PROMPT } from "@t3tools/shared/composerContextReferences";

import { quickChatDisplayText } from "./quickChatContexts";

export interface QuickChatMessage {
  readonly id: string;
  readonly role: "user" | "assistant";
  readonly text: string;
  readonly streaming: boolean;
  /** Names of the files sent with it. */
  readonly files: ReadonlyArray<string>;
}

export interface PendingQuickChatMessage {
  readonly id: string;
  readonly text: string;
  readonly files: ReadonlyArray<string>;
}

/**
 * The conversation without the work between: what was asked and what was answered. Messages the
 * server has not echoed yet stand at the end.
 */
export function quickChatMessages(
  items: ReadonlyArray<OrchestrationV2ProjectedTurnItem>,
  pending: ReadonlyArray<PendingQuickChatMessage>,
): ReadonlyArray<QuickChatMessage> {
  const messages: QuickChatMessage[] = [];
  const echoed = new Set<string>();
  for (const { item } of items) {
    if (item.type === "user_message") {
      echoed.add(item.messageId);
      messages.push({
        id: item.messageId,
        role: "user",
        text: item.text === ATTACHMENT_ONLY_BOOTSTRAP_PROMPT ? "" : quickChatDisplayText(item.text),
        streaming: false,
        files: item.attachments.map((attachment) => attachment.name),
      });
    } else if (item.type === "assistant_message" && item.text.trim() !== "") {
      messages.push({
        id: item.messageId,
        role: "assistant",
        text: item.text,
        streaming: item.streaming,
        files: [],
      });
    }
  }
  for (const { id, text, files } of pending) {
    if (!echoed.has(id))
      messages.push({
        id,
        role: "user",
        text: quickChatDisplayText(text),
        streaming: false,
        files,
      });
  }
  return messages;
}
