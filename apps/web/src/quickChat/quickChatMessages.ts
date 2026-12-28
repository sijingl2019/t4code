import type { OrchestrationV2ProjectedTurnItem } from "@t3tools/contracts/orchestrationV2";

export interface QuickChatMessage {
  readonly id: string;
  readonly role: "user" | "assistant";
  readonly text: string;
  readonly streaming: boolean;
}

export interface PendingQuickChatMessage {
  readonly id: string;
  readonly text: string;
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
      messages.push({ id: item.messageId, role: "user", text: item.text, streaming: false });
    } else if (item.type === "assistant_message" && item.text.trim() !== "") {
      messages.push({
        id: item.messageId,
        role: "assistant",
        text: item.text,
        streaming: item.streaming,
      });
    }
  }
  for (const { id, text } of pending) {
    if (!echoed.has(id)) messages.push({ id, role: "user", text, streaming: false });
  }
  return messages;
}
