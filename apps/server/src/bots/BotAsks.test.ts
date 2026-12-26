import { assert, describe, it } from "@effect/vitest";
import { ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { type Bot } from "@t3tools/contracts/bots";
import {
  type OrchestrationV2DomainEvent,
  type OrchestrationV2ThreadShell,
} from "@t3tools/contracts/orchestrationV2";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";

import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as ThreadLaunchService from "../orchestration-v2/ThreadLaunchService.ts";
import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as ServerSettingsModule from "../serverSettings.ts";
import * as BotAsks from "./BotAsks.ts";

const rex: Bot = {
  id: "rex",
  name: "Rex",
  folder: "rex",
  projectId: ProjectId.make("project-rex"),
  avatar: "🤖",
  homeThreadId: ThreadId.make("rex-home"),
  createdAt: "2026-12-01T00:00:00.000Z",
};

const shell = (id: string, patch: Partial<Record<"archivedAt", string>> = {}) =>
  ({
    id: ThreadId.make(id),
    projectId: ProjectId.make(id === "rex-home" ? "project-rex" : "project-code"),
    title: id,
    deletedAt: null,
    archivedAt: null,
    ...patch,
  }) as unknown as OrchestrationV2ThreadShell;
const shells = new Map([
  ["code:1", shell("code:1")],
  ["rex-home", shell("rex-home")],
  ["old", shell("old", { archivedAt: "2026-12-01" })],
]);

interface Sent {
  readonly threadId: string;
  readonly messageId: string;
  readonly text: string;
}

const setup = Effect.gen(function* () {
  const events = yield* Queue.unbounded<OrchestrationV2DomainEvent>();
  const sent = yield* Queue.unbounded<Sent>();
  const replies = new Map<string, string>();
  const context = yield* Layer.build(
    BotAsks.layer.pipe(
      Layer.provide(
        Layer.mergeAll(
          ServerSettingsModule.layerTest({ bots: [rex] }),
          Layer.mock(ProjectService.ProjectService)({}),
          Layer.mock(ThreadLaunchService.ThreadLaunchService)({}),
          Layer.mock(Orchestrator.OrchestratorV2)({ streamDomainEvents: Stream.fromQueue(events) }),
          Layer.mock(ProjectionStore.ProjectionStoreV2)({
            getThreadRecords: ((_thread: string, _kinds: unknown, filter: never) => {
              const { messageRunIds } = filter as { messageRunIds: ReadonlyArray<string> };
              const text = replies.get(messageRunIds[0]!);
              return Effect.succeed({
                messages: text === undefined ? [] : [{ text, streaming: false }],
              });
            }) as never,
          }),
          Layer.mock(ThreadManagementService.ThreadManagementService)({
            getThreadShell: (id) => Effect.succeed(shells.get(id) ?? null),
            sendToThread: (input) => Queue.offer(sent, input).pipe(Effect.as({} as never)),
          }),
        ),
      ),
      Layer.provide(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
    ),
  );
  const asks = Context.get(context, BotAsks.BotAsks);
  const ended = (userMessageId: string, runId: string, status: string) =>
    Queue.offer(events, {
      type: "run.updated",
      threadId: "rex-home",
      payload: { id: runId, userMessageId, status },
    } as unknown as OrchestrationV2DomainEvent);
  const question = Effect.gen(function* () {
    yield* asks.ask(shells.get("code:1")!, yield* asks.resolve("Rex"), "Latest list?");
    return yield* Queue.take(sent);
  });
  return { asks, sent, replies, ended, question };
});

describe("BotAsks", () => {
  it.effect("queues the question in the bot's Home Chat and sends its answer back once", () =>
    Effect.gen(function* () {
      const { sent, replies, ended, question } = yield* setup;
      const asked = yield* question;
      assert.equal(asked.threadId, "rex-home");
      assert.include(asked.text, "> Latest list?");

      replies.set("run-1", "Two bugs are open.");
      yield* ended("someone-else", "run-0", "completed");
      yield* ended(asked.messageId, "run-1", "running");
      yield* ended(asked.messageId, "run-1", "completed");
      yield* ended(asked.messageId, "run-1", "completed");
      yield* ended(asked.messageId, "run-2", "failed");
      const answer = yield* Queue.take(sent);
      assert.equal(answer.threadId, "code:1");
      assert.include(answer.text, "> Two bugs are open.");
      // The next delivery is the failure, so the repeated end sent nothing.
      assert.include((yield* Queue.take(sent)).text, "failed before it answered");
    }).pipe(Effect.scoped),
  );

  it.effect("reports a stopped run and a silent one, and caps a long answer", () =>
    Effect.gen(function* () {
      const { sent, replies, ended, question } = yield* setup;
      const { messageId } = yield* question;
      yield* ended(messageId, "run-1", "interrupted");
      assert.include((yield* Queue.take(sent)).text, "was stopped");
      replies.set("run-2", "NO_REPLY");
      yield* ended(messageId, "run-2", "completed");
      assert.include((yield* Queue.take(sent)).text, "without an answer");
      replies.set("run-3", "x".repeat(50_000));
      yield* ended(messageId, "run-3", "completed");
      const long = (yield* Queue.take(sent)).text;
      assert.isBelow(long.length, 5_000);
      assert.include(long, 't3_thread_read({"threadId":"rex-home"');
    }).pipe(Effect.scoped),
  );

  it.effect("refuses an archived chat, an unknown one and the asking chat itself", () =>
    Effect.gen(function* () {
      const { asks } = yield* setup;
      assert.include((yield* Effect.flip(asks.resolve("old"))).message, "archived");
      assert.include((yield* Effect.flip(asks.resolve("nope"))).message, "No bot or thread");
      const self = yield* asks.resolve("code:1");
      assert.include(
        (yield* Effect.flip(asks.ask(shells.get("code:1")!, self, "?"))).message,
        "the chat you are in",
      );
    }).pipe(Effect.scoped),
  );
});
