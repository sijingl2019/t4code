// oxlint-disable effecttsgo/node-builtin-import -- the Feishu SDK takes Node streams and paths.
/**
 * Feishu for bots (Orca's Slack connector, on Feishu): each bot may own a Feishu app, linked by QR
 * (`registerApp`). DMs and group @mentions reach it over the app's long connection, one bot chat per
 * Feishu conversation; each finished run's final message is replied to the message that started it.
 */
import * as NodeFSP from "node:fs/promises";
import * as NodePath from "node:path";

import * as Lark from "@larksuiteoapi/node-sdk";
import { CommandId, MessageId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { BotError, type Bot } from "@t3tools/contracts/bots";
import { type OrchestrationV2DomainEvent } from "@t3tools/contracts/orchestrationV2";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";
import * as SqlClient from "effect/sql/SqlClient";

import * as ServerConfig from "../config.ts";
import * as Orchestrator from "../orchestration-v2/Orchestrator.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as Scheduler from "../scheduling/Scheduler.ts";
import { forkParked } from "../serverActivation.ts";
import * as ServerSettingsModule from "../serverSettings.ts";
import { makeBotTranscriber } from "./botSpeech.ts";
import { makeBotChatLauncher } from "./botChats.ts";
import { botHomePath, botReplyText } from "./botHome.ts";

export interface FeishuConnectStart {
  readonly url: string;
  readonly expireIn: number;
}

export class FeishuConnector extends Context.Service<
  FeishuConnector,
  {
    /**
     * Starts creating the bot's Feishu app: returns the link to open (or scan) in Feishu. Once the
     * owner confirms there, the app is saved on the bot, and the owner may ask it.
     */
    readonly connect: (botId: string) => Effect.Effect<FeishuConnectStart, BotError>;
    /**
     * Posts as the bot: to `to` (a chat id, a person's open id or email), else to the Feishu
     * conversation `threadId` answers, in its topic. Returns the posted message ids.
     */
    readonly send: (
      botId: string,
      threadId: ThreadId,
      input: {
        readonly to?: string | undefined;
        readonly text?: string | undefined;
        readonly files?: ReadonlyArray<string> | undefined;
      },
    ) => Effect.Effect<ReadonlyArray<string>, BotError>;
    /** The Feishu chats the bot's app is in, for `to`. */
    readonly chats: (
      botId: string,
    ) => Effect.Effect<ReadonlyArray<{ readonly chatId: string; readonly name: string }>, BotError>;
  }
>()("t3/bots/FeishuConnector") {}

const fail = (cause: unknown) =>
  new BotError({ message: cause instanceof Error ? cause.message : String(cause) });

const MESSAGE_PREFIX = "bot-feishu:";
const WORKING_EMOJI = "OnIt";
const DONE_EMOJI = "DONE";

/** The T4 message id a Feishu message becomes; the reply is routed back by it. */
export const feishuMessageId = (botId: string, chatId: string, messageId: string) =>
  MessageId.make(`${MESSAGE_PREFIX}${encodeURIComponent(botId)}:${chatId}:${messageId}`);

export function parseFeishuMessageId(
  id: string,
): { readonly botId: string; readonly chatId: string; readonly messageId: string } | null {
  if (!id.startsWith(MESSAGE_PREFIX)) return null;
  const [botId, chatId, messageId] = id.slice(MESSAGE_PREFIX.length).split(":");
  if (!botId || !chatId || !messageId) return null;
  try {
    return { botId: decodeURIComponent(botId), chatId, messageId };
  } catch {
    return null;
  }
}

/** A direct message is one conversation; in a group each @mention starts one, its topic continues it. */
export const feishuConversationKey = (
  msg: Pick<Lark.NormalizedMessage, "chatType" | "chatId" | "threadId" | "rootId" | "messageId">,
) => (msg.chatType === "p2p" ? msg.chatId : (msg.threadId ?? msg.rootId ?? msg.messageId));

function feishuPrompt(input: {
  readonly senderName: string;
  readonly direct: boolean;
  readonly content: string;
  readonly files: ReadonlyArray<string>;
}): string {
  return [
    `[Feishu: ${input.senderName} asked you in ${input.direct ? "a direct message" : "a group, mentioning you"}. Your final message is posted back there as your reply, so make it the whole answer. A progress note or a file before it goes through t4_feishu_send. To post nothing, make it only NO_REPLY.]`,
    "",
    input.content,
    ...(input.files.length > 0
      ? ["", "Files they sent (saved locally):", ...input.files.map((path) => `- \`${path}\``)]
      : []),
  ].join("\n");
}

export const feishuMessageContent = Effect.fn("FeishuConnector.messageContent")(function* (
  msg: Pick<Lark.NormalizedMessage, "rawContentType" | "resources" | "messageId" | "content">,
  download: (
    request: Parameters<Lark.Client["im"]["v1"]["messageResource"]["get"]>[0],
  ) => Promise<AsyncIterable<unknown>>,
  transcribe: (pcm: Float32Array) => Effect.Effect<string, BotError>,
) {
  if (msg.rawContentType !== "audio") return msg.content;
  const audio = msg.resources.find((resource) => resource.type === "audio");
  if (!audio) return yield* fail("Missing voice message");
  const pcm = yield* Effect.tryPromise({
    try: async () => {
      const resource = await download({
        params: { type: "file" },
        path: { message_id: msg.messageId, file_key: audio.fileKey },
      });
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of resource) {
        if (!Buffer.isBuffer(chunk) || size + chunk.length > 4 * 1024 * 1024)
          throw new Error("Invalid voice message size");
        size += chunk.length;
        chunks.push(chunk);
      }
      const bytes = Buffer.concat(chunks, size);
      if (
        bytes.toString("ascii", 0, 4) !== "OggS" ||
        bytes.toString("ascii", 28, 36) !== "OpusHead"
      )
        throw new Error("Expected Ogg Opus audio");
      const { OggOpusDecoder } = await import("ogg-opus-decoder");
      // The decoder accepts sampleRate at runtime but omits it from its constructor type.
      const options = { sampleRate: 16_000, forceStereo: false };
      const decoder = new OggOpusDecoder(options);
      try {
        await decoder.ready;
        const decoded = await decoder.decodeFile(bytes);
        const samples = decoded.channelData[0];
        if (
          !samples?.length ||
          decoded.errors.length ||
          Number(decoded.sampleRate) !== options.sampleRate
        )
          throw new Error("Invalid voice recording");
        for (let i = 0; i < samples.length; i++) {
          samples[i] = Math.max(-1, Math.min(1, samples[i]!));
        }
        return samples;
      } finally {
        decoder.free();
      }
    },
    catch: fail,
  });
  const text = (yield* transcribe(pcm)).trim();
  if (!text) return yield* fail("No speech detected");
  return text;
});

const IMAGE_FILE = /\.(png|jpe?g|gif|webp|bmp)$/i;

const safeFileName = (name: string) =>
  name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").slice(0, 120);

type RegisterAppResult = Awaited<ReturnType<typeof Lark.registerApp>>;

/** Asks Feishu to create an app for the bot; `ready` gives the link once Feishu has made one. */
function registerFeishuApp(
  name: string,
  handlers: {
    readonly onDone: (result: RegisterAppResult) => void;
    readonly onEnded: (error: unknown) => void;
  },
) {
  const abort = new AbortController();
  const ready = new Promise<FeishuConnectStart>((resolve, reject) => {
    Lark.registerApp({
      source: "t4code",
      signal: abort.signal,
      createOnly: true,
      appPreset: { name, desc: `${name}, a T4 Code bot` },
      addons: {
        scopes: {
          tenant: [
            "im:message",
            "im:message:send_as_bot",
            "im:message.p2p_msg:readonly",
            "im:message.group_at_msg:readonly",
            "im:resource",
            "im:message.reactions:write_only",
          ],
        },
        events: { items: { tenant: ["im.message.receive_v1"] } },
      },
      onQRCodeReady: (info) => resolve({ url: info.url, expireIn: info.expireIn }),
    }).then(handlers.onDone, (error: unknown) => {
      reject(error);
      handlers.onEnded(error);
    });
  });
  return { abort, ready };
}

interface LiveChannel {
  readonly key: string;
  readonly channel: Lark.LarkChannel;
}

export const layer = Layer.effect(
  FeishuConnector,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const settingsService = yield* ServerSettingsModule.ServerSettingsService;
    const threads = yield* ThreadManagementService.ThreadManagementService;
    const orchestrator = yield* Orchestrator.OrchestratorV2;
    const projections = yield* ProjectionStore.ProjectionStoreV2;
    const scheduler = yield* Scheduler.Scheduler;
    const botSpeech = yield* makeBotTranscriber;
    const config = yield* ServerConfig.ServerConfig;
    const launchChat = yield* makeBotChatLauncher;
    const runFork = Effect.runForkWith(yield* Effect.context<never>());

    yield* sql`
      CREATE TABLE IF NOT EXISTS t4_bot_feishu_threads (
        bot_id TEXT NOT NULL,
        conversation TEXT NOT NULL,
        thread_id TEXT NOT NULL,
        PRIMARY KEY (bot_id, conversation)
      )
    `.pipe(Effect.orDie);
    // Added after the table first shipped; ALTER fails harmlessly once the column exists.
    yield* sql`ALTER TABLE t4_bot_feishu_threads ADD COLUMN chat_id TEXT`.pipe(Effect.ignore);
    yield* sql`ALTER TABLE t4_bot_feishu_threads ADD COLUMN last_message_id TEXT`.pipe(
      Effect.ignore,
    );

    const channels = new Map<string, LiveChannel>();
    const readSettings = settingsService.getSettings.pipe(Effect.mapError(fail));
    const findBot = (botId: string) =>
      readSettings.pipe(Effect.map((settings) => settings.bots.find((bot) => bot.id === botId)));

    const saveFiles = (bot: Bot, channel: Lark.LarkChannel, msg: Lark.NormalizedMessage) =>
      Effect.tryPromise({
        try: async () => {
          const dir = NodePath.join(botHomePath(config.baseDir, bot), "inbox");
          const paths: string[] = [];
          for (const resource of msg.resources) {
            if (resource.type !== "image" && resource.type !== "file") continue;
            const bytes = await channel.downloadResource(resource.fileKey, resource.type);
            await NodeFSP.mkdir(dir, { recursive: true });
            const name =
              resource.fileName ??
              `${resource.fileKey}.${resource.type === "image" ? "png" : "bin"}`;
            const path = NodePath.join(dir, `${msg.messageId}-${safeFileName(name)}`);
            await NodeFSP.writeFile(path, bytes);
            paths.push(path);
          }
          return paths;
        },
        catch: fail,
      });

    const handleMessage = Effect.fn("FeishuConnector.handleMessage")(function* (
      botId: string,
      channel: Lark.LarkChannel,
      msg: Lark.NormalizedMessage,
    ) {
      const bot = yield* findBot(botId);
      if (bot?.feishu === undefined || !bot.feishu.enabled) return;
      const send = (markdown: string) =>
        Effect.tryPromise({
          try: () => channel.send(msg.chatId, { markdown }, { replyTo: msg.messageId }),
          catch: fail,
        });
      if (!bot.feishu.allowedOpenIds.includes(msg.senderId)) {
        yield* send(
          `I only take requests from people my owner allowed. Your Feishu id is \`${msg.senderId}\`; ask them to add it in ${bot.name}'s settings in T4 Code.`,
        );
        return;
      }
      if (msg.rawContentType === "audio" && !(yield* botSpeech.ready)) {
        yield* send(
          "Voice messages are disabled. My owner can download TinyASR in Settings → Voice. Please send text for now.",
        );
        return;
      }
      yield* Effect.tryPromise({
        try: () => channel.addReaction(msg.messageId, WORKING_EMOJI),
        catch: fail,
      }).pipe(Effect.ignore);
      const content = yield* feishuMessageContent(
        msg,
        async (request) =>
          (await channel.rawClient.im.v1.messageResource.get(request)).getReadableStream(),
        botSpeech.transcribe,
      ).pipe(
        Effect.catch((error) =>
          Effect.gen(function* () {
            yield* Effect.logWarning("Feishu voice transcription failed", { reason: error._tag });
            yield* Effect.tryPromise({
              try: () => channel.removeReactionByEmoji(msg.messageId, WORKING_EMOJI),
              catch: fail,
            }).pipe(Effect.ignore);
            yield* send("I couldn't transcribe this voice message. Please try again or send text.");
            return null;
          }),
        ),
      );
      if (content === null) return;
      const files = yield* saveFiles(bot, channel, msg).pipe(
        Effect.catch((error: BotError) =>
          Effect.logWarning("Feishu file download failed", { error: error.message }).pipe(
            Effect.as([] as string[]),
          ),
        ),
      );
      const text = feishuPrompt({
        senderName: msg.senderName ?? msg.senderId,
        direct: msg.chatType === "p2p",
        content,
        files,
      });
      const messageId = feishuMessageId(bot.id, msg.chatId, msg.messageId);
      const conversation = feishuConversationKey(msg);
      const [mapped] = yield* sql<{ readonly thread_id: string }>`
        SELECT thread_id FROM t4_bot_feishu_threads
        WHERE bot_id = ${bot.id} AND conversation = ${conversation}
      `.pipe(Effect.mapError(fail));
      const shell =
        mapped === undefined
          ? null
          : yield* threads
              .getThreadShell(ThreadId.make(mapped.thread_id))
              .pipe(Effect.mapError(fail));
      if (shell !== null && shell.deletedAt === null) {
        yield* sql`
          UPDATE t4_bot_feishu_threads SET chat_id = ${msg.chatId}, last_message_id = ${msg.messageId}
          WHERE bot_id = ${bot.id} AND conversation = ${conversation}
        `.pipe(Effect.mapError(fail));
        yield* threads
          .sendToThread({
            projectId: shell.projectId,
            commandId: CommandId.make(messageId),
            threadId: shell.id,
            messageId,
            text,
            attachments: [],
            mode: "queue",
            createdBy: "user",
            creationSource: "server",
          })
          .pipe(Effect.mapError(fail));
        return;
      }
      const firstLine = content.split("\n")[0]?.trim().slice(0, 60) || "message";
      // Where it came from, as Orca names Slack threads: the group's name, or the person in a DM.
      const place =
        msg.chatType === "p2p"
          ? (msg.senderName ?? "Direct message")
          : yield* Effect.tryPromise({
              try: () => channel.getChatInfo(msg.chatId),
              catch: fail,
            }).pipe(
              Effect.map((info) => (info.name ? `#${info.name}` : "#group")),
              Effect.orElseSucceed(() => "#group"),
            );
      const threadId = yield* launchChat(bot, {
        id: messageId,
        title: `Feishu · ${place} · ${firstLine}`,
        text,
        createdBy: "user",
      });
      yield* sql`
        INSERT OR REPLACE INTO t4_bot_feishu_threads
          (bot_id, conversation, thread_id, chat_id, last_message_id)
        VALUES (${bot.id}, ${conversation}, ${threadId}, ${msg.chatId}, ${msg.messageId})
      `.pipe(Effect.mapError(fail));
    });

    const open = (bot: Bot, key: string) => {
      const feishu = bot.feishu;
      if (feishu === undefined || typeof feishu.appSecret !== "string") return;
      const channel = Lark.createLarkChannel({
        appId: feishu.appId,
        appSecret: feishu.appSecret,
        domain: feishu.domain === "lark" ? Lark.Domain.Lark : Lark.Domain.Feishu,
        loggerLevel: Lark.LoggerLevel.warn,
        source: "t4code",
        policy: { dmMode: "open", requireMention: true, respondToMentionAll: false },
      });
      channel.on("message", (msg) => {
        runFork(
          handleMessage(bot.id, channel, msg).pipe(
            Effect.catchCause((cause) => Effect.logWarning("Feishu message failed", { cause })),
          ),
        );
      });
      channel.on("error", (error) => {
        runFork(Effect.logWarning("Feishu channel error", { bot: bot.name, error: error.message }));
      });
      channels.set(bot.id, { key, channel });
      channel.connect().catch((error: unknown) => {
        runFork(
          Effect.logWarning("Feishu connection failed", { bot: bot.name, error: String(error) }),
        );
        // Forget it after a pause so the next sync tick retries (e.g. once the app is published).
        runFork(
          Effect.sleep("30 seconds").pipe(
            Effect.andThen(
              Effect.sync(() => {
                if (channels.get(bot.id)?.channel === channel) channels.delete(bot.id);
              }),
            ),
          ),
        );
      });
    };

    const close = (botId: string) => {
      const live = channels.get(botId);
      channels.delete(botId);
      live?.channel.disconnect().catch(() => undefined);
    };

    /** Keeps one live channel per bot with an enabled Feishu app, reconnecting when its app changes. */
    const sync = Effect.gen(function* () {
      const settings = yield* readSettings;
      const wanted = new Set<string>();
      for (const bot of settings.bots) {
        const feishu = bot.feishu;
        if (!feishu?.enabled || !feishu.appId || typeof feishu.appSecret !== "string") continue;
        if (!feishu.appSecret) continue;
        wanted.add(bot.id);
        const key = `${feishu.domain}|${feishu.appId}|${feishu.appSecret}`;
        if (channels.get(bot.id)?.key === key) continue;
        close(bot.id);
        open(bot, key);
      }
      for (const botId of channels.keys()) if (!wanted.has(botId)) close(botId);
    });
    yield* scheduler.register("bot-feishu", sync);
    yield* Effect.addFinalizer(() =>
      Effect.sync(() => {
        for (const botId of channels.keys()) close(botId);
      }),
    );

    // A run reports a status more than once; act on each run's first report of each kind.
    const answered = new Set<string>();
    const reply = Effect.fn("FeishuConnector.reply")(function* (event: OrchestrationV2DomainEvent) {
      if (event.type !== "run.updated") return;
      const run = event.payload;
      const ref = parseFeishuMessageId(run.userMessageId);
      if (ref === null || run.delegatedTaskId !== undefined) return;
      const terminal =
        run.status === "completed" || run.status === "failed" || run.status === "waiting";
      if (!terminal) return;
      const once = `${run.id}:${run.status}`;
      if (answered.has(once)) return;
      answered.add(once);
      const channel = channels.get(ref.botId)?.channel;
      if (channel === undefined) return;
      const post = (markdown: string) =>
        Effect.tryPromise({
          try: () => channel.send(ref.chatId, { markdown }, { replyTo: ref.messageId }),
          catch: fail,
        });
      if (run.status === "waiting") {
        yield* post(
          "I'm waiting on my owner in T4 Code (an approval or a question) before I go on.",
        );
        return;
      }
      yield* Effect.tryPromise({
        try: () => channel.removeReactionByEmoji(ref.messageId, WORKING_EMOJI),
        catch: fail,
      }).pipe(Effect.ignore);
      if (run.status === "failed") {
        yield* post(
          "Sorry, I couldn't finish this one. My owner can see what went wrong in T4 Code.",
        );
        return;
      }
      const { messages } = yield* projections.getThreadRecords(event.threadId, ["messages"], {
        messageRoles: ["assistant"],
        messageRunIds: [run.id],
      });
      const text = botReplyText(messages.findLast((m) => !m.streaming)?.text ?? "");
      if (text !== null) yield* post(text);
      yield* Effect.tryPromise({
        try: () => channel.addReaction(ref.messageId, DONE_EMOJI),
        catch: fail,
      }).pipe(Effect.ignore);
    });
    yield* forkParked(
      Stream.runForEach(orchestrator.streamDomainEvents, (event) =>
        reply(event).pipe(
          Effect.catchCause((cause) => Effect.logWarning("Feishu reply failed", { cause })),
        ),
      ),
    );

    const pending = new Map<string, AbortController>();
    const saveApp = Effect.fn("FeishuConnector.saveApp")(function* (
      botId: string,
      result: RegisterAppResult,
    ) {
      const settings = yield* readSettings;
      yield* settingsService
        .updateSettings({
          bots: settings.bots.map((bot) =>
            bot.id === botId
              ? {
                  ...bot,
                  feishu: {
                    enabled: true,
                    domain: result.user_info?.tenant_brand === "lark" ? "lark" : "feishu",
                    appId: result.client_id,
                    appSecret: result.client_secret,
                    // Whoever confirmed the app in Feishu is the owner, and may ask it.
                    allowedOpenIds: result.user_info?.open_id ? [result.user_info.open_id] : [],
                  },
                }
              : bot,
          ),
        })
        .pipe(Effect.mapError(fail));
      yield* Effect.logInfo("Feishu app linked to bot", { botId, appId: result.client_id });
    });

    const connect: FeishuConnector["Service"]["connect"] = Effect.fn("FeishuConnector.connect")(
      function* (botId) {
        const bot = yield* findBot(botId);
        if (bot === undefined) return yield* fail(`Unknown bot: ${botId}`);
        pending.get(botId)?.abort();
        const started = registerFeishuApp(bot.name, {
          onDone: (result) => {
            if (pending.get(botId) === started.abort) pending.delete(botId);
            runFork(
              saveApp(botId, result).pipe(
                Effect.catchCause((cause) =>
                  Effect.logWarning("Saving the Feishu app failed", { cause }),
                ),
              ),
            );
          },
          onEnded: (error) => {
            if (pending.get(botId) === started.abort) pending.delete(botId);
            runFork(Effect.logInfo("Feishu app linking ended", { error: String(error) }));
          },
        });
        pending.set(botId, started.abort);
        return yield* Effect.tryPromise({ try: () => started.ready, catch: fail });
      },
    );

    const liveChannel = (botId: string) => {
      const channel = channels.get(botId)?.channel;
      return channel === undefined
        ? Effect.fail(fail("This bot has no Feishu app connected (or it is turned off)."))
        : Effect.succeed(channel);
    };

    const send: FeishuConnector["Service"]["send"] = Effect.fn("FeishuConnector.send")(
      function* (botId, threadId, input) {
        const channel = yield* liveChannel(botId);
        const files = input.files ?? [];
        if (!input.text?.trim() && files.length === 0) return yield* fail("Nothing to send.");
        let to = input.to;
        let replyTo: string | undefined;
        if (to === undefined) {
          const [row] = yield* sql<{
            readonly chat_id: string | null;
            readonly last_message_id: string | null;
          }>`
            SELECT chat_id, last_message_id FROM t4_bot_feishu_threads
            WHERE bot_id = ${botId} AND thread_id = ${threadId}
          `.pipe(Effect.mapError(fail));
          if (!row?.chat_id) {
            return yield* fail(
              "This chat answers no Feishu conversation; pass `to` (a chat id from t4_feishu_chats, an open id or an email).",
            );
          }
          to = row.chat_id;
          replyTo = row.last_message_id ?? undefined;
        }
        const target = to;
        const options = replyTo === undefined ? {} : { replyTo };
        return yield* Effect.tryPromise({
          try: async () => {
            const ids: string[] = [];
            if (input.text?.trim()) {
              ids.push((await channel.send(target, { markdown: input.text }, options)).messageId);
            }
            for (const path of files) {
              const message = IMAGE_FILE.test(path)
                ? { image: { source: path } }
                : { file: { source: path, fileName: NodePath.basename(path) } };
              ids.push((await channel.send(target, message, options)).messageId);
            }
            return ids;
          },
          catch: fail,
        });
      },
    );

    const chats: FeishuConnector["Service"]["chats"] = Effect.fn("FeishuConnector.chats")(
      function* (botId) {
        const channel = yield* liveChannel(botId);
        const result = yield* Effect.tryPromise({
          try: () => channel.rawClient.im.v1.chat.list({ params: { page_size: 100 } }),
          catch: fail,
        });
        return (result.data?.items ?? []).flatMap((chat) =>
          chat.chat_id ? [{ chatId: chat.chat_id, name: chat.name ?? "" }] : [],
        );
      },
    );

    return FeishuConnector.of({ connect, send, chats });
  }),
);
