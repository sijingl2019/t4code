/**
 * A bot's workers (Orca's workers under a bot chat): threads outside the bot's home that one of its
 * chats started or messaged, kept on the bot's settings record so the sidebar shows them under that
 * chat without a query of its own.
 */
import { botForProject, type Bot } from "@t3tools/contracts/bots";
import { type OrchestrationV2DomainEvent } from "@t3tools/contracts/orchestrationV2";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import { forkParked } from "../serverActivation.ts";
import * as ServerSettingsModule from "../serverSettings.ts";

/** The most workers a bot keeps listed; older ones drop off. */
const MAX_WORKERS = 40;

export class BotWorkers extends Context.Service<BotWorkers, Record<string, never>>()(
  "t3/bots/BotWorkers",
) {}

/** The bot's workers with this one added last; unchanged when already listed under that chat. */
export function withWorker(
  workers: Bot["workers"],
  worker: NonNullable<Bot["workers"]>[number],
): NonNullable<Bot["workers"]> | null {
  const current = workers ?? [];
  if (
    current.some(
      (entry) =>
        entry.threadId === worker.threadId && entry.parentThreadId === worker.parentThreadId,
    )
  ) {
    return null;
  }
  return [...current.filter((entry) => entry.threadId !== worker.threadId), worker].slice(
    -MAX_WORKERS,
  );
}

export const layer = Layer.effect(
  BotWorkers,
  Effect.gen(function* () {
    const orchestrator = yield* Orchestrator.OrchestratorV2;
    const threads = yield* ThreadManagementService.ThreadManagementService;
    const settingsService = yield* ServerSettingsModule.ServerSettingsService;

    const record = Effect.fn("BotWorkers.record")(function* (event: OrchestrationV2DomainEvent) {
      if (event.type !== "message.updated") return;
      const sender = event.payload.senderThreadId;
      if (sender === undefined || sender === event.threadId) return;
      const settings = yield* settingsService.getSettings;
      if (settings.bots.length === 0) return;
      const [from, to] = yield* Effect.all([
        threads.getThreadShell(sender),
        threads.getThreadShell(event.threadId),
      ]);
      if (from === null || to === null) return;
      const bot = botForProject(settings.bots, from.projectId);
      // Only threads outside the bot's home are its workers; its own chats list themselves.
      if (bot === undefined || to.projectId === bot.projectId) return;
      const workers = withWorker(bot.workers, { threadId: to.id, parentThreadId: from.id });
      if (workers === null) return;
      yield* settingsService.updateSettings({
        bots: settings.bots.map((entry) => (entry.id === bot.id ? { ...entry, workers } : entry)),
      });
    });

    yield* forkParked(
      Stream.runForEach(orchestrator.streamDomainEvents, (event) =>
        record(event).pipe(
          Effect.catchCause((cause) => Effect.logWarning("Bot worker record failed", { cause })),
        ),
      ),
    );
    return BotWorkers.of({});
  }),
);
