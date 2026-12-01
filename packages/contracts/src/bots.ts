/**
 * Bots (ported from Orca): a named agent with a home folder (`<baseDir>/bots/<folder>`) holding
 * SOUL.md (who it is) and MEMORY.md (what it remembers). The home is a T4 project, so its chats are
 * that project's threads; the bot reaches other projects through the T4 MCP tools.
 */
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { IsoDateTime, ProjectId, ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";
import { ModelSelection } from "./modelSelection.ts";

const BOT_NAME_MAX_LENGTH = 64;
const UNNAMED_BOT_NAME = "New bot";
export const DEFAULT_BOT_AVATAR = "🤖";

// The name is written into the bot's files; a line break would forge their structure.
const BotName = TrimmedNonEmptyString.check(
  Schema.isMaxLength(BOT_NAME_MAX_LENGTH),
  Schema.makeFilter(
    (name) => !/\p{Cc}/u.test(name) || "Bot names cannot contain control characters",
  ),
);

const BotFolder = TrimmedNonEmptyString.check(Schema.isPattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/));

export const Bot = Schema.Struct({
  id: TrimmedNonEmptyString,
  name: BotName,
  /** The home's name under `<baseDir>/bots`, reserved at create; never a path. */
  folder: BotFolder,
  /** The T4 project whose workspace root is the home folder. */
  projectId: ProjectId,
  avatar: Schema.String.pipe(Schema.withDecodingDefault(Effect.succeed(DEFAULT_BOT_AVATAR))),
  createdAt: IsoDateTime,
});
export type Bot = typeof Bot.Type;

export const BotCreateInput = Schema.Struct({
  /** Empty names it "New bot", numbered past the bots that hold it. */
  name: Schema.String.check(Schema.isMaxLength(BOT_NAME_MAX_LENGTH)),
  avatar: Schema.optional(Schema.String),
  /** SOUL.md's text; omitted seeds the starter soul. */
  soul: Schema.optional(Schema.String),
  modelSelection: Schema.optional(Schema.NullOr(ModelSelection)),
});
export type BotCreateInput = typeof BotCreateInput.Type;

export const BotUpdateInput = Schema.Struct({
  id: TrimmedNonEmptyString,
  name: Schema.optional(BotName),
  avatar: Schema.optional(Schema.String),
  soul: Schema.optional(Schema.String),
  memory: Schema.optional(Schema.String),
});
export type BotUpdateInput = typeof BotUpdateInput.Type;

export const BotIdInput = Schema.Struct({ id: TrimmedNonEmptyString });
export type BotIdInput = typeof BotIdInput.Type;

export const BotDetails = Schema.Struct({
  bot: Bot,
  homePath: Schema.String,
  soul: Schema.String,
  memory: Schema.String,
});
export type BotDetails = typeof BotDetails.Type;

export const BotCreateResult = Schema.Struct({
  bot: Bot,
  /** The bot's first chat, started with its first-run kickoff. */
  threadId: ThreadId,
});
export type BotCreateResult = typeof BotCreateResult.Type;

export class BotError extends Schema.TaggedError<BotError>()("BotError", {
  message: Schema.String,
}) {}

/** `requested`, or with none "New bot", else the first free "New bot 2", "New bot 3"… */
export function newBotName(requested: string, bots: ReadonlyArray<{ readonly name: string }>) {
  if (requested.trim()) return requested.trim();
  const used = new Set(bots.map((bot) => bot.name.toLowerCase()));
  let name = UNNAMED_BOT_NAME;
  for (let n = 2; used.has(name.toLowerCase()); n += 1) name = `${UNNAMED_BOT_NAME} ${n}`;
  return name;
}

export function botForProject(
  bots: ReadonlyArray<Bot> | undefined,
  projectId: string,
): Bot | undefined {
  return bots?.find((bot) => bot.projectId === projectId);
}

/** Waiting: its work waits on something outside the bot and its owner; Needs you waits on the owner. */
export const BOT_ITEM_STATUSES = [
  "planned",
  "working",
  "waiting",
  "needs_you",
  "done",
  "canceled",
] as const;
export const BotItemStatus = Schema.Literals(BOT_ITEM_STATUSES);
export type BotItemStatus = typeof BotItemStatus.Type;
export const isOpenBotItemStatus = (status: BotItemStatus) =>
  status !== "done" && status !== "canceled";

/** One decision put to the owner; each option becomes a quick-reply button. */
export const BotItemAsk = Schema.Struct({
  question: TrimmedNonEmptyString,
  options: Schema.Array(TrimmedNonEmptyString),
  /** Index into `options`. */
  recommended: Schema.optional(Schema.Int),
});
export type BotItemAsk = typeof BotItemAsk.Type;

export const BotItemLink = Schema.Struct({
  kind: Schema.Literals(["thread", "url", "file"]),
  ref: TrimmedNonEmptyString,
});
export type BotItemLink = typeof BotItemLink.Type;

export const BotItemEvent = Schema.Struct({
  id: Schema.Int,
  kind: Schema.Literals(["created", "status", "comment", "edit", "link"]),
  actor: Schema.Literals(["bot", "owner"]),
  text: Schema.String,
  status: Schema.optional(BotItemStatus),
  createdAt: IsoDateTime,
});
export type BotItemEvent = typeof BotItemEvent.Type;

export const BotItem = Schema.Struct({
  botId: TrimmedNonEmptyString,
  number: Schema.Int,
  title: TrimmedNonEmptyString,
  description: Schema.String,
  doneMeans: Schema.String,
  status: BotItemStatus,
  /** What a Waiting item waits on. */
  waitingOn: Schema.String,
  /** The bot chat that owns the item; the owner's comments are mailed there. */
  threadId: Schema.NullOr(ThreadId),
  /** Questions still waiting on the owner. */
  asks: Schema.Array(BotItemAsk),
  links: Schema.Array(BotItemLink),
  version: Schema.Int,
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type BotItem = typeof BotItem.Type;

export const BotItemDetails = Schema.Struct({
  item: BotItem,
  events: Schema.Array(BotItemEvent),
});
export type BotItemDetails = typeof BotItemDetails.Type;

export const BotItemsListInput = Schema.Struct({
  /** Omitted lists every bot's items. */
  botId: Schema.optional(TrimmedNonEmptyString),
  includeClosed: Schema.optional(Schema.Boolean),
});
export type BotItemsListInput = typeof BotItemsListInput.Type;

export const BotItemRef = Schema.Struct({ botId: TrimmedNonEmptyString, number: Schema.Int });
export type BotItemRef = typeof BotItemRef.Type;

export const BotItemCommentInput = Schema.Struct({
  ...BotItemRef.fields,
  text: TrimmedNonEmptyString,
});
export type BotItemCommentInput = typeof BotItemCommentInput.Type;

export const BotItemSetStatusInput = Schema.Struct({
  ...BotItemRef.fields,
  status: BotItemStatus,
});
export type BotItemSetStatusInput = typeof BotItemSetStatusInput.Type;
