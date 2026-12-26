import { CommandId, MessageId } from "@t3tools/contracts/baseSchemas";
import { BotError, type Bot } from "@t3tools/contracts/bots";
import { type OrchestrationV2Actor } from "@t3tools/contracts/orchestrationV2";
import {
  DEFAULT_PROVIDER_INTERACTION_MODE,
  type ProviderInteractionMode,
  type RuntimeMode,
} from "@t3tools/contracts/providerPolicy";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import * as ThreadLaunchService from "../orchestration-v2/ThreadLaunchService.ts";
import * as ProjectService from "../project/ProjectService.ts";
import * as ServerSettingsModule from "../serverSettings.ts";

const fail = (cause: unknown) =>
  new BotError({ message: cause instanceof Error ? cause.message : String(cause) });

/** Starts new chats in a bot's home with a first message, on the bot's model. */
export const makeBotChatLauncher = Effect.gen(function* () {
  const settingsService = yield* ServerSettingsModule.ServerSettingsService;
  const projects = yield* ProjectService.ProjectService;
  const threadLaunch = yield* ThreadLaunchService.ThreadLaunchService;
  return Effect.fn("bots.launchBotChat")(function* (
    bot: Bot,
    input: {
      readonly id: string;
      readonly title: string;
      readonly text: string;
      readonly createdBy: OrchestrationV2Actor;
      readonly runtimeMode?: RuntimeMode;
      readonly interactionMode?: ProviderInteractionMode;
    },
  ) {
    const settings = yield* settingsService.getSettings.pipe(Effect.mapError(fail));
    const project = yield* projects.getById(bot.projectId).pipe(Effect.mapError(fail));
    if (Option.isNone(project)) return yield* fail(`The home project of ${bot.name} is gone.`);
    const modelSelection = resolveProjectSettings(settings, project.value.id, project.value)
      .settings.defaultModelSelection;
    if (modelSelection === null) return yield* fail(`No model set for ${bot.name}.`);
    const launched = yield* threadLaunch
      .launch({
        commandId: CommandId.make(input.id),
        projectId: bot.projectId,
        title: input.title.slice(0, 200),
        modelSelection,
        runtimeMode: input.runtimeMode ?? settings.defaultRuntimeMode,
        interactionMode: input.interactionMode ?? DEFAULT_PROVIDER_INTERACTION_MODE,
        workspaceStrategy: { type: "root" },
        initialMessage: { messageId: MessageId.make(input.id), text: input.text, attachments: [] },
        createdBy: input.createdBy,
        creationSource: "server",
      })
      .pipe(Effect.mapError(fail));
    return launched.threadId;
  });
});
