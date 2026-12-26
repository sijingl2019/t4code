import { describe, expect, it } from "@effect/vitest";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import { ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as SecureRandom from "effect/crypto/SecureRandom";

import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as ServerSettingsModule from "../serverSettings.ts";
import * as BotItemService from "./BotItemService.ts";

const chat = ThreadId.make("bot-chat");
const sent: string[] = [];

const threads = Layer.mock(ThreadManagementService.ThreadManagementService)({
  getThreadShell: () =>
    Effect.succeed({ projectId: ProjectId.make("bot:b1"), deletedAt: null } as never),
  sendToThread: (input) => Effect.sync(() => void sent.push(input.text)) as never,
});

const settings = Layer.mock(ServerSettingsModule.ServerSettingsService)({
  getSettings: Effect.succeed({ bots: [] } as never),
});

const layer = BotItemService.layer.pipe(
  Layer.provide(Layer.mergeAll(threads, settings, SecureRandom.layerWebCrypto)),
  Layer.provideMerge(NodeSqliteClient.layer({ filename: ":memory:" })),
);

describe("BotItemService", () => {
  it.effect("numbers items per bot and lists only open ones by default", () =>
    Effect.gen(function* () {
      const items = yield* BotItemService.BotItemService;
      const first = yield* items.add("b1", chat, { title: "Fix login" });
      const other = yield* items.add("b2", null, { title: "Other bot" });
      const second = yield* items.add("b1", chat, { title: "Review PR" });
      expect([first.number, other.number, second.number]).toEqual([1, 1, 2]);
      yield* items.update("b1", 2, "bot", { status: "done" });
      expect((yield* items.list({ botId: "b1" })).map((item) => item.number)).toEqual([1]);
      expect(yield* items.list({ botId: "b1", includeClosed: true })).toHaveLength(2);
    }).pipe(Effect.provide(layer)),
  );

  it.effect("an owner's answer clears the asks, resumes the work and mails the chat", () =>
    Effect.gen(function* () {
      sent.length = 0;
      const items = yield* BotItemService.BotItemService;
      yield* items.add("b1", chat, { title: "Pick a database" });
      const asked = yield* items.update("b1", 1, "bot", {
        status: "needs_you",
        comment: "Two options fit.",
        asks: [{ question: "Which one?", options: ["Postgres", "SQLite"], recommended: 0 }],
      });
      expect(asked.asks).toHaveLength(1);
      expect(sent).toEqual([]);
      const answered = yield* items.update("b1", 1, "owner", { comment: "Which one?\nSQLite" });
      expect(answered.status).toBe("working");
      expect(answered.asks).toEqual([]);
      expect(sent).toHaveLength(1);
      expect(sent[0]).toContain('commented on item 1 "Pick a database"');
      expect(sent[0]).toContain("> SQLite");
    }).pipe(Effect.provide(layer)),
  );

  it.effect("refuses stale versions and field edits on closed items", () =>
    Effect.gen(function* () {
      const items = yield* BotItemService.BotItemService;
      const item = yield* items.add("b1", chat, { title: "Ship it" });
      yield* items.update("b1", 1, "bot", { comment: "Started." });
      const stale = yield* Effect.flip(
        items.update("b1", 1, "bot", { title: "x", expectedVersion: item.version }),
      );
      expect(stale.message).toContain("changed since version");
      yield* items.update("b1", 1, "bot", { status: "canceled", comment: "Dropped." });
      const closed = yield* Effect.flip(items.update("b1", 1, "bot", { title: "Again" }));
      expect(closed.message).toContain("is closed");
      const { events } = yield* items.get("b1", 1);
      expect(events.map((event) => event.kind)).toEqual([
        "created",
        "comment",
        "status",
        "comment",
      ]);
    }).pipe(Effect.provide(layer)),
  );
});
