/**
 * Bots (ported from Orca): each bot is a home folder under `<baseDir>/bots` registered as a T4
 * project, so its chats are that project's threads and its agent loads the home's AGENTS.md.
 */
import { type McpServerName, type McpServerTransport } from "@t3tools/contracts/agentTools";
import { CommandId, MessageId, ProjectId } from "@t3tools/contracts/baseSchemas";
import {
  BotError,
  DEFAULT_BOT_AVATAR,
  newBotName,
  type Bot,
  type BotCreateInput,
  type BotCreateResult,
  type BotDetails,
  type BotTool,
  type BotToolSetInput,
  type BotUpdateInput,
} from "@t3tools/contracts/bots";
import { DEFAULT_PROVIDER_INTERACTION_MODE } from "@t3tools/contracts/providerPolicy";
import { type ServerSettings } from "@t3tools/contracts/settings";
import { resolveProjectSettings } from "@t3tools/shared/projectSettings";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as SecureRandom from "effect/crypto/SecureRandom";

import * as ServerConfig from "../config.ts";
import * as ThreadLaunchService from "../orchestration-v2/ThreadLaunchService.ts";
import * as ProjectService from "../project/ProjectService.ts";
import { forkParked } from "../serverActivation.ts";
import { SECRET_REDACTED } from "../settingsSecrets.ts";
import * as ServerSettingsModule from "../serverSettings.ts";
import {
  botFirstRunMessage,
  botFolderSlug,
  botHomePath,
  botsRoot,
  readBotHomeFiles,
  reserveBotFolder,
  writeBotHome,
  writeBotHomeFile,
} from "./botHome.ts";

export interface BotCreateOptions {
  /** Added to the first-run kickoff: where the bot came from and what to read first. */
  readonly kickoff?: string;
  /** Runs once the bot and its home exist, before its first chat starts. */
  readonly prepare?: (bot: Bot, homePath: string) => Effect.Effect<void, BotError>;
}

export class BotService extends Context.Service<
  BotService,
  {
    readonly create: (
      input: BotCreateInput,
      options?: BotCreateOptions,
    ) => Effect.Effect<BotCreateResult, BotError>;
    readonly update: (input: BotUpdateInput) => Effect.Effect<Bot, BotError>;
    /** Removes the bot and its project; the home folder stays on disk with its soul and memory. */
    readonly remove: (id: string) => Effect.Effect<void, BotError>;
    readonly get: (id: string) => Effect.Effect<BotDetails, BotError>;
    /** The MCP servers its chats get: its own, then this machine's it inherits. */
    readonly tools: (id: string) => Effect.Effect<ReadonlyArray<BotTool>, BotError>;
    readonly setTool: (input: BotToolSetInput) => Effect.Effect<ReadonlyArray<BotTool>, BotError>;
  }
>()("t3/bots/BotService") {}

const fail = (cause: unknown) =>
  new BotError({ message: cause instanceof Error ? cause.message : String(cause) });

const emojiIcon = (avatar: string) => ({
  kind: "emoji" as const,
  emoji: avatar.trim() || DEFAULT_BOT_AVATAR,
});

export const layer = Layer.effect(
  BotService,
  Effect.gen(function* () {
    const settingsService = yield* ServerSettingsModule.ServerSettingsService;
    const projects = yield* ProjectService.ProjectService;
    const config = yield* ServerConfig.ServerConfig;
    const threadLaunch = yield* ThreadLaunchService.ThreadLaunchService;
    const random = yield* SecureRandom.SecureRandom;

    const readSettings = settingsService.getSettings.pipe(Effect.mapError(fail));
    // ponytail: read-modify-write of the whole list; bots change rarely and only from the owner.
    const saveBots = (bots: ReadonlyArray<Bot>) =>
      settingsService.updateSettings({ bots: [...bots] }).pipe(Effect.mapError(fail));

    const findBot = Effect.fn("BotService.findBot")(function* (id: string) {
      const settings = yield* readSettings;
      const bot = settings.bots.find((entry) => entry.id === id);
      if (bot === undefined) return yield* fail(`Unknown bot: ${id}`);
      return { settings, bot };
    });

    const home = (bot: Bot) => botHomePath(config.baseDir, bot);

    const create: BotService["Service"]["create"] = Effect.fn("BotService.create")(
      function* (input, options) {
        const settings = yield* readSettings;
        const modelSelection =
          input.modelSelection ??
          resolveProjectSettings(settings, null).settings.defaultModelSelection;
        if (modelSelection === null) {
          return yield* fail("Pick a model for the bot, or set a default model in Settings.");
        }
        const name = newBotName(input.name, settings.bots);
        const id = yield* random.uuidV4();
        const folder = yield* Effect.tryPromise({
          try: () => reserveBotFolder(botsRoot(config.baseDir), botFolderSlug(name)),
          catch: fail,
        });
        const now = DateTime.formatIso(yield* DateTime.now);
        const projectId = ProjectId.make(`bot:${id}`);
        const bot: Bot = {
          id,
          name,
          folder,
          projectId,
          avatar: input.avatar?.trim() || DEFAULT_BOT_AVATAR,
          createdAt: now,
        };
        yield* Effect.tryPromise({
          try: () => writeBotHome(home(bot), bot, input.soul),
          catch: fail,
        });
        const project = yield* projects
          .create({
            commandId: CommandId.make(`bot-create:${id}`),
            projectId,
            title: name,
            workspaceRoot: home(bot),
            defaultModelSelection: modelSelection,
          })
          .pipe(Effect.mapError(fail));
        yield* projects
          .update({
            commandId: CommandId.make(`bot-create:${id}:icon`),
            projectId: project.id,
            projectIcon: emojiIcon(bot.avatar),
          })
          .pipe(Effect.mapError(fail));
        yield* saveBots([...settings.bots, bot]);
        if (options?.prepare) yield* options.prepare(bot, home(bot));
        const launched = yield* threadLaunch
          .launch({
            commandId: CommandId.make(`bot-first-run:${id}`),
            projectId: project.id,
            title: name,
            modelSelection,
            runtimeMode: settings.defaultRuntimeMode,
            interactionMode: DEFAULT_PROVIDER_INTERACTION_MODE,
            workspaceStrategy: { type: "root" },
            initialMessage: {
              messageId: MessageId.make(`bot-first-run:${id}`),
              text: [botFirstRunMessage(bot), options?.kickoff].filter(Boolean).join("\n\n"),
              attachments: [],
            },
            createdBy: "system",
            creationSource: "server",
          })
          .pipe(Effect.mapError(fail));
        const withHome: Bot = { ...bot, homeThreadId: launched.threadId };
        const latest = yield* readSettings;
        yield* saveBots(latest.bots.map((entry) => (entry.id === bot.id ? withHome : entry)));
        return { bot: withHome, threadId: launched.threadId };
      },
    );

    const update: BotService["Service"]["update"] = Effect.fn("BotService.update")(
      function* (input) {
        const { settings, bot } = yield* findBot(input.id);
        const next: { -readonly [K in keyof Bot]: Bot[K] } = {
          ...bot,
          ...(input.name === undefined ? {} : { name: input.name }),
          ...(input.avatar === undefined
            ? {}
            : { avatar: input.avatar.trim() || DEFAULT_BOT_AVATAR }),
          ...(input.lookAround === undefined ? {} : { lookAround: input.lookAround }),
          ...(input.tidyUp === undefined ? {} : { tidyUp: input.tidyUp }),
        };
        if (input.feishu === null) delete next.feishu;
        else if (input.feishu !== undefined) {
          // The client sees the saved secret redacted and sends it back that way when unchanged.
          next.feishu = {
            ...input.feishu,
            appSecret:
              input.feishu.appSecret === SECRET_REDACTED
                ? (bot.feishu?.appSecret ?? "")
                : input.feishu.appSecret,
          };
        }
        const folder = home(next);
        yield* Effect.tryPromise({
          try: async () => {
            await writeBotHome(folder, next);
            if (input.soul !== undefined) await writeBotHomeFile(folder, "SOUL.md", input.soul);
            if (input.memory !== undefined)
              await writeBotHomeFile(folder, "MEMORY.md", input.memory);
          },
          catch: fail,
        });
        if (next.name !== bot.name || next.avatar !== bot.avatar) {
          yield* projects
            .update({
              commandId: CommandId.make(`bot-update:${bot.id}:${yield* Clock.currentTimeMillis}`),
              projectId: bot.projectId,
              title: next.name,
              projectIcon: emojiIcon(next.avatar),
            })
            .pipe(Effect.mapError(fail));
        }
        if (
          next.name !== bot.name ||
          next.avatar !== bot.avatar ||
          input.lookAround !== undefined ||
          input.tidyUp !== undefined ||
          input.feishu !== undefined
        ) {
          yield* saveBots(settings.bots.map((entry) => (entry.id === bot.id ? next : entry)));
        }
        return next;
      },
    );

    const remove: BotService["Service"]["remove"] = Effect.fn("BotService.remove")(function* (id) {
      const { settings, bot } = yield* findBot(id);
      const project = yield* projects.getById(bot.projectId).pipe(Effect.mapError(fail));
      if (Option.isSome(project)) {
        yield* projects
          .delete({
            commandId: CommandId.make(`bot-delete:${bot.id}:${yield* Clock.currentTimeMillis}`),
            projectId: bot.projectId,
            force: true,
          })
          .pipe(Effect.mapError(fail));
      }
      yield* saveBots(settings.bots.filter((entry) => entry.id !== id));
    });

    const get: BotService["Service"]["get"] = Effect.fn("BotService.get")(function* (id) {
      const { bot } = yield* findBot(id);
      const homePath = home(bot);
      const files = yield* Effect.tryPromise({
        try: () => readBotHomeFiles(homePath),
        catch: fail,
      });
      return { bot, homePath, ...files };
    });

    // A new build's rules reach every bot's AGENTS.md at startup.
    yield* forkParked(
      readSettings.pipe(
        Effect.flatMap((settings) =>
          Effect.forEach(settings.bots, (bot) =>
            Effect.tryPromise({ try: () => writeBotHome(home(bot), bot), catch: fail }),
          ),
        ),
        Effect.catchCause((cause) => Effect.logWarning("Bot home refresh failed", { cause })),
      ),
    );

    const targetOf = (transport: McpServerTransport) =>
      transport.type === "http" ? transport.url : [transport.command, ...transport.args].join(" ");

    const toolsOf = (settings: ServerSettings, bot: Bot): ReadonlyArray<BotTool> => {
      const own = settings.projectSettingsOverrides[bot.projectId]?.mcpServers ?? {};
      return [
        ...Object.entries(own).flatMap(([name, server]) =>
          server.transport === undefined
            ? []
            : [
                {
                  name,
                  source: "bot" as const,
                  enabled: server.enabled,
                  target: targetOf(server.transport),
                },
              ],
        ),
        ...Object.entries(settings.mcpServers)
          .filter(([name]) => own[name as McpServerName]?.transport === undefined)
          .map(([name, server]) => ({
            name,
            source: "machine" as const,
            enabled: server.enabled && own[name as McpServerName]?.enabled !== false,
            target: targetOf(server.transport),
          })),
      ];
    };

    const tools: BotService["Service"]["tools"] = Effect.fn("BotService.tools")(function* (id) {
      const { settings, bot } = yield* findBot(id);
      return toolsOf(settings, bot);
    });

    const setTool: BotService["Service"]["setTool"] = Effect.fn("BotService.setTool")(
      function* (input) {
        const { settings, bot } = yield* findBot(input.id);
        const change = input.change;
        const ownTransport =
          settings.projectSettingsOverrides[bot.projectId]?.mcpServers?.[input.name]?.transport;
        const entry =
          change.kind === "remove"
            ? null
            : change.kind === "enabled"
              ? {
                  enabled: change.enabled,
                  ...(ownTransport === undefined ? {} : { transport: ownTransport }),
                }
              : {
                  enabled: true,
                  transport:
                    change.kind === "http"
                      ? { type: "http" as const, url: change.url, headers: [] }
                      : {
                          type: "stdio" as const,
                          command: change.command,
                          args: [...change.args],
                          env: [],
                        },
                };
        const saved = yield* settingsService
          .updateProjectMcpServer(bot.projectId, input.name, entry)
          .pipe(Effect.mapError(fail));
        return toolsOf(saved, bot);
      },
    );

    return BotService.of({ create, update, remove, get, tools, setTool });
  }),
);
