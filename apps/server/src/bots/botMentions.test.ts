// oxlint-disable effecttsgo/node-builtin-import -- builds home paths the way the server does.
import * as NodePath from "node:path";

import { assert, describe, it } from "@effect/vitest";
import { ProjectId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { type Bot } from "@t3tools/contracts/bots";
import { type OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import { serializeComposerFileLink } from "@t3tools/shared/composerTrigger";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ServerConfig from "../config.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as ServerSettingsModule from "../serverSettings.ts";
import { makeMessageProjector, mentionedBots } from "./botMentions.ts";
import { botHomePath } from "./botHome.ts";

const bot = (id: string, name: string, homeThreadId?: string): Bot => ({
  id,
  name,
  folder: id,
  projectId: ProjectId.make(`project-${id}`),
  avatar: "🤖",
  ...(homeThreadId === undefined ? {} : { homeThreadId: ThreadId.make(homeThreadId) }),
  createdAt: "2026-12-01T00:00:00.000Z",
});
const rex = bot("rex", "Rex", "rex-home");
const ada = bot("ada", "审查员");

const shells: Record<string, { projectId: string; archivedAt?: string }> = {
  code: { projectId: "project-code" },
  other: { projectId: "project-code" },
  "rex-home": { projectId: "project-rex" },
  "rex-chat": { projectId: "project-rex" },
  "rex-old": { projectId: "project-rex", archivedAt: "2026-12-01" },
  "ada-chat": { projectId: "project-ada" },
};

const layer = Layer.mergeAll(
  Layer.mock(ProjectionStore.ProjectionStoreV2)({
    getThreadShell: (threadId) => {
      const shell = shells[threadId];
      return Effect.succeed(
        shell === undefined
          ? null
          : ({
              id: threadId,
              deletedAt: null,
              archivedAt: null,
              ...shell,
            } as unknown as OrchestrationV2ThreadShell),
      );
    },
  }),
  ServerSettingsModule.layerTest({ bots: [rex, ada] }),
  ServerConfig.layerTest(process.cwd(), { prefix: "t4-bot-mentions-" }),
).pipe(Layer.provideMerge(NodeServices.layer));

const project = (caller: string, text: string, threadIds: ReadonlyArray<string> = []) =>
  Effect.gen(function* () {
    const projectMessage = yield* makeMessageProjector;
    const refs = threadIds.map((id) => `[${id}](t3-context://v1/thread/thread_${id})`);
    return yield* projectMessage(ThreadId.make(caller), {
      text: [text, ...refs].join(" "),
      context: {
        records: threadIds.map((id) => ({
          version: 1 as const,
          kind: "thread" as const,
          contextId: `thread_${id}` as never,
          label: id,
          environmentId: "env-1" as never,
          threadId: ThreadId.make(id),
          title: id,
        })),
      },
    });
  });

const mention = (target: Bot) =>
  Effect.map(ServerConfig.ServerConfig, ({ baseDir }) =>
    serializeComposerFileLink(botHomePath(baseDir, target)),
  );

describe("mentionedBots", () => {
  it("matches a bot's home only, at the end of a message too", () => {
    const base = NodePath.resolve("base dir");
    const link = serializeComposerFileLink(botHomePath(base, rex));
    assert.deepEqual(mentionedBots(`ask ${link}`, [rex, ada], base), [rex]);
    const inside = serializeComposerFileLink(NodePath.join(botHomePath(base, rex), "SOUL.md"));
    assert.deepEqual(mentionedBots(`read ${inside} Rex`, [rex, ada], base), []);
  });
});

it.layer(layer)("bot mentions in a message", (it) => {
  it.effect("tells a project's agent to ask the bot and end its turn", () =>
    Effect.gen(function* () {
      const text = yield* project("code", `latest list? ${yield* mention(rex)}`);
      assert.include(text, 't4_ask with {"to":"rex"}');
      assert.notInclude(text, "t4_bot_send");
    }),
  );

  it.effect("lets a bot hand over the job too, and says nothing of itself", () =>
    Effect.gen(function* () {
      const text = yield* project("ada-chat", `${yield* mention(rex)} ${yield* mention(ada)}`);
      assert.include(text, 't4_ask with {"to":"rex"}');
      assert.include(text, "t4_bot_send (handoff)");
      assert.notInclude(text, "审查员");
    }),
  );

  it.effect("asks the picked chat instead of reading it", () =>
    Effect.gen(function* () {
      const text = yield* project("code", "status?", ["rex-chat"]);
      assert.include(text, 't4_ask with {"to":"rex-chat"}');
      assert.notInclude(text, "Read its newest messages");
    }),
  );

  it.effect("never falls back to another chat when the picked one is closed or this one", () =>
    Effect.gen(function* () {
      const closed = yield* project("code", "status?", ["rex-old"]);
      assert.include(closed, "can't take messages (it was archived or deleted)");
      assert.notInclude(closed, "t4_ask");
      assert.include(yield* project("rex-chat", "", ["rex-chat"]), "it is this chat");
    }),
  );

  it.effect("leaves an ordinary thread to its newest page, then a question", () =>
    Effect.gen(function* () {
      const text = yield* project("code", "compare", ["other"]);
      assert.include(text, "Read its newest messages");
      assert.notInclude(text, "T4 bot");
    }),
  );
});
