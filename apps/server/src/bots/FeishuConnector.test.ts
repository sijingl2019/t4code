import { describe, expect, it } from "@effect/vitest";

import { botReplyText } from "./botHome.ts";

import { feishuConversationKey, feishuMessageId, parseFeishuMessageId } from "./FeishuConnector.ts";

describe("Feishu connector", () => {
  it("routes a run back to the Feishu message that started it", () => {
    const id = feishuMessageId("bot:1/a", "oc_chat", "om_msg");
    expect(parseFeishuMessageId(id)).toEqual({
      botId: "bot:1/a",
      chatId: "oc_chat",
      messageId: "om_msg",
    });
    expect(parseFeishuMessageId("bot-upkeep:x")).toBeNull();
    expect(parseFeishuMessageId("bot-feishu:only-bot")).toBeNull();
  });

  it("keeps one conversation per DM and per group topic", () => {
    const base = { chatId: "oc_1", messageId: "om_1" };
    expect(feishuConversationKey({ ...base, chatType: "p2p", rootId: "om_0" })).toBe("oc_1");
    expect(feishuConversationKey({ ...base, chatType: "group" })).toBe("om_1");
    expect(feishuConversationKey({ ...base, chatType: "group", rootId: "om_0" })).toBe("om_0");
    expect(
      feishuConversationKey({ ...base, chatType: "group", rootId: "om_0", threadId: "omt_9" }),
    ).toBe("omt_9");
  });

  it("posts nothing for a quiet final message", () => {
    expect(botReplyText("Done: the fix is in.")).toBe("Done: the fix is in.");
    expect(botReplyText("NO_REPLY")).toBeNull();
    expect(botReplyText("Nothing new.\n**NO_REPLY**")).toBeNull();
    expect(botReplyText("   ")).toBeNull();
  });
});
