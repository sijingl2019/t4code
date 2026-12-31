import { describe, expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";

import { botReplyText } from "./botHome.ts";

import {
  feishuConversationKey,
  feishuMessageContent,
  feishuMessageId,
  parseFeishuMessageId,
} from "./FeishuConnector.ts";

describe("Feishu connector", () => {
  it.effect("replaces a voice message with its transcript using the inbound message resource", () =>
    Effect.gen(function* () {
      // Ten 20 ms mono Opus packets in an Ogg stream.
      const recording = Buffer.from(
        "T2dnUwACAAAAAAAAAAABAAAAAAAAAM9umvYBE09wdXNIZWFkAQEAAIA+AAAAAABPZ2dTAAAAAAAAAAAAAAEAAAABAAAAh1hgGgEQT3B1c1RhZ3MAAAAAAAAAAE9nZ1MABIAlAAAAAAAAAQAAAAIAAACy2fq0CgMDAwMDAwMDAwP4/v74/v74/v74/v74/v74/v74/v74/v74/v74/v4=",
        "base64",
      );
      const content = yield* feishuMessageContent(
        {
          messageId: "om_voice",
          rawContentType: "audio",
          content: '<audio key="file_voice"/>',
          resources: [{ type: "audio", fileKey: "file_voice" }],
        },
        async (request) => {
          expect(request).toEqual({
            params: { type: "file" },
            path: { message_id: "om_voice", file_key: "file_voice" },
          });
          return (async function* () {
            yield recording;
          })();
        },
        (pcm) => {
          expect(pcm).toBeInstanceOf(Float32Array);
          expect(pcm.length).toBe(3200);
          return Effect.succeed("  你好  ");
        },
      );
      expect(content).toBe("你好");
    }),
  );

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
