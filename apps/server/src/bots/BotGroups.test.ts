import { describe, expect, it } from "@effect/vitest";
import { mentionedBotIds, type BotGroup } from "@t3tools/contracts/bots";

import { groupMessageId, ownerPostRecipients, parseGroupMessageId } from "./BotGroups.ts";
import { botMailText, soulDescription } from "./BotMail.ts";

const bots = [
  { id: "a", name: "Rex" },
  { id: "b", name: "Rex Junior" },
  { id: "c", name: "审查员" },
];
const group = (replyMode: BotGroup["replyMode"]): BotGroup => ({
  id: "g",
  name: "Team",
  botIds: ["a", "b", "c"],
  replyMode,
  createdAt: "2026-12-01T00:00:00.000Z",
});

describe("bot groups", () => {
  it("finds @-mentions by whole name, CJK names too", () => {
    expect(mentionedBotIds("@Rex can you look?", bots)).toEqual(["a"]);
    expect(mentionedBotIds("ask @rex junior", bots)).toEqual(["a", "b"]);
    expect(mentionedBotIds("@Rexy no", bots)).toEqual([]);
    expect(mentionedBotIds("请 @审查员 看一下", bots)).toEqual(["c"]);
  });

  it("asks members by reply mode plus whoever is mentioned", () => {
    expect(ownerPostRecipients(group({ kind: "all" }), [])).toEqual(["a", "b", "c"]);
    expect(ownerPostRecipients(group({ kind: "mentions" }), [])).toEqual([]);
    expect(ownerPostRecipients(group({ kind: "mentions" }), ["c"])).toEqual(["c"]);
    expect(ownerPostRecipients(group({ kind: "bot", botId: "b" }), ["c"])).toEqual(["b", "c"]);
  });

  it("carries the group and relay hop in the chat message id", () => {
    expect(parseGroupMessageId(groupMessageId("g:1", 2, "n"))).toEqual({ groupId: "g:1", hop: 2 });
    expect(parseGroupMessageId("bot-mail:x")).toBeNull();
  });
});

describe("bot mail", () => {
  it("quotes the sender and says how to answer a question", () => {
    const text = botMailText(
      { name: "Rex", threadId: "t1" },
      { type: "question", subject: "Which DB?", text: "Postgres or\nSQLite?" },
    );
    expect(text).toContain("[T4 mail from bot Rex: question] Which DB?");
    expect(text).toContain("> Postgres or\n> SQLite?");
    expect(text).toContain('type "answer", to "Rex", chat "t1"');
  });

  it("describes a bot by its soul's first paragraph, not the starter line", () => {
    expect(soulDescription("# Rex\n\nReviews pull requests.\nTersely.\n\n## Never")).toBe(
      "Reviews pull requests. Tersely.",
    );
    expect(
      soulDescription(
        "# Rex\n\nDescribe Rex here: what it is for, how it talks, and what it must never do.\n",
      ),
    ).toBe("");
  });
});
