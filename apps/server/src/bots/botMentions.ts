// oxlint-disable effecttsgo/node-builtin-import -- compares home paths with Node path rules.
/**
 * A bot, or one of its chats, picked under `@` (Orca's `bot-mention-context`): that message tells the
 * agent who the bot is and how to ask it, so it gets an answer instead of reading the bot's history.
 */
import * as NodePath from "node:path";

import { type ThreadId } from "@t3tools/contracts/baseSchemas";
import { botForProject, type Bot } from "@t3tools/contracts/bots";
import { type ComposerContextRecord } from "@t3tools/contracts/composerContext";
import { type OrchestrationV2ThreadShell } from "@t3tools/contracts/orchestrationV2";
import { projectComposerContextForProvider } from "@t3tools/shared/composerContextReferences";
import { collectComposerInlineTokens } from "@t3tools/shared/composerInlineTokens";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import * as ServerConfig from "../config.ts";
import * as ProjectionStore from "../orchestration-v2/ProjectionStore.ts";
import * as ServerSettingsModule from "../serverSettings.ts";
import {
  makeInputTranslator,
  type TranslatableMessage,
} from "../translation/messageTranslation.ts";
import { soulDescription } from "./BotMail.ts";
import { botHomePath, readBotHomeFiles } from "./botHome.ts";

const ABOUT_MAX_CHARS = 300;

/** Bot-written text stays one quoted line that cannot open or close a tag. */
const quoted = (text: string) =>
  JSON.stringify(
    text
      .replace(/\s+/g, " ")
      .trim()
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;"),
  );

export function botMentionNote(input: {
  readonly bot: Pick<Bot, "id" | "name">;
  readonly about: string;
  /** The picked chat, or why it takes nothing; without one the Home Chat is asked. */
  readonly chat?: { readonly threadId: ThreadId } | { readonly refused: string } | undefined;
  /** Only a bot can hand another bot a job. */
  readonly fromBot: boolean;
}): string {
  const { bot, chat } = input;
  const about = input.about.slice(0, ABOUT_MAX_CHARS);
  const who = `${quoted(bot.name)} is the user's T4 bot${about ? ` (${quoted(about)})` : ""}.${chat === undefined ? "" : " The user picked one of its chats."}`;
  if (chat !== undefined && "refused" in chat) {
    return `${who} That chat can't take messages (${chat.refused}). Don't send this to any other chat; tell the user.`;
  }
  const to = JSON.stringify({ to: chat?.threadId ?? bot.id });
  const handoff = input.fromBot ? ` To give it the job instead, use t4_bot_send (handoff).` : "";
  return `${who} To ask it, call t4_ask with ${to} and your question, then end your turn: its answer comes back to this chat, summarized.${handoff} Ask only when the user's message wants something from it. Don't read its files or page through its chats to answer for it. If it can't be asked, tell the user and don't try another chat.`;
}

// Home folder names are lowercase slugs, so ignoring case never confuses two bots.
const samePath = (left: string, right: string) =>
  NodePath.resolve(left).toLowerCase() === NodePath.resolve(right).toLowerCase();

/** The bots whose home folder `text` mentions, once each, as the `@` list inserts them. */
export function mentionedBots(text: string, bots: ReadonlyArray<Bot>, baseDir: string) {
  // A mention token ends at whitespace, and a sent message is trimmed.
  const paths = collectComposerInlineTokens(`${text} `).flatMap((token) =>
    token.type === "mention" && NodePath.isAbsolute(token.value) ? [token.value] : [],
  );
  return paths.length === 0
    ? []
    : bots.filter((bot) => paths.some((path) => samePath(path, botHomePath(baseDir, bot))));
}

const isLive = (shell: OrchestrationV2ThreadShell | null) =>
  shell !== null && shell.deletedAt === null && shell.archivedAt === null;

/** A message as the provider reads it: in English when its sender asked, its bot mentions explained. */
export const makeMessageProjector = Effect.gen(function* () {
  const projections = yield* ProjectionStore.ProjectionStoreV2;
  // Optional, so the upstream services that use this keep their own requirements.
  const settingsService = yield* Effect.serviceOption(ServerSettingsModule.ServerSettingsService);
  const config = yield* Effect.serviceOption(ServerConfig.ServerConfig);
  const translateInput = yield* makeInputTranslator;

  const shellOf = (threadId: ThreadId) =>
    projections.getThreadShell(threadId).pipe(Effect.orElseSucceed(() => null));

  const notesFor = Effect.fn("bots.mentionNotes")(function* (
    callerId: ThreadId,
    text: string,
    records: ReadonlyArray<ComposerContextRecord>,
  ) {
    const threadNotes = new Map<string, string>();
    const botNotes: string[] = [];
    const none = { threadNotes, botNotes };
    if (Option.isNone(settingsService) || Option.isNone(config)) return none;
    const { baseDir } = config.value;
    const settings = yield* settingsService.value.getSettings.pipe(Effect.option);
    const bots = Option.isSome(settings) ? settings.value.bots : [];
    if (bots.length === 0) return none;

    const named = mentionedBots(text, bots, baseDir);
    const chats = records.flatMap((record) =>
      record.kind === "thread" && "threadId" in record ? [record.threadId] : [],
    );
    if (named.length === 0 && chats.length === 0) return none;

    const caller = yield* shellOf(callerId);
    const callingBot = caller === null ? undefined : botForProject(bots, caller.projectId);
    const note = Effect.fnUntraced(function* (
      bot: Bot,
      chat?: Parameters<typeof botMentionNote>[0]["chat"],
    ) {
      const about = yield* Effect.promise(() =>
        readBotHomeFiles(botHomePath(baseDir, bot)).then(
          (files) => soulDescription(files.soul),
          () => "",
        ),
      );
      return botMentionNote({ bot, about, chat, fromBot: callingBot !== undefined });
    });

    for (const bot of named) {
      if (bot.id !== callingBot?.id) botNotes.push(yield* note(bot));
    }
    for (const threadId of new Set(chats)) {
      const shell = yield* shellOf(threadId);
      const bot = shell === null ? undefined : botForProject(bots, shell.projectId);
      if (bot === undefined) continue;
      const chat =
        threadId === callerId
          ? { refused: "it is this chat" }
          : isLive(shell)
            ? { threadId }
            : { refused: "it was archived or deleted" };
      threadNotes.set(threadId, yield* note(bot, chat));
    }
    return none;
  });

  return Effect.fn("bots.projectMessage")(function* (
    callerId: ThreadId,
    message: Omit<TranslatableMessage, "context"> & {
      readonly context?:
        | {
            readonly records: ReadonlyArray<ComposerContextRecord>;
            readonly translate?: boolean | undefined;
          }
        | null
        | undefined;
    },
  ) {
    const records = message.context?.records ?? [];
    const { threadNotes, botNotes } = yield* notesFor(callerId, message.text, records);
    const text = projectComposerContextForProvider({
      text: yield* translateInput(message),
      records,
      threadNotes,
    });
    return botNotes.length === 0
      ? text
      : `${text}\n\n<t4_context>\n${botNotes.join("\n")}\n</t4_context>`;
  });
});
