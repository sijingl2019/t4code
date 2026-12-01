/**
 * Bots (ported from Orca): a named agent with a home folder (`<baseDir>/bots/<folder>`) holding
 * SOUL.md (who it is) and MEMORY.md (what it remembers). The home is a T4 project, so its chats are
 * that project's threads; the bot reaches other projects through the T4 MCP tools.
 */
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { IsoDateTime, ProjectId, ThreadId, TrimmedNonEmptyString } from "./baseSchemas.ts";
import { ModelSelection } from "./modelSelection.ts";
import { SettingsSecretValue } from "./settingsSecretValue.ts";
import { McpServerName } from "./agentTools.ts";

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

/** Local hours each Look around preset runs at; nothing runs at night. */
export const LOOK_AROUND_EVERY = {
  "every-4h": [8, 12, 16, 20],
  "every-2h": [8, 10, 12, 14, 16, 18, 20],
  "twice-daily": [8, 13],
  mornings: [8],
} as const satisfies Record<string, ReadonlyArray<number>>;
export const LOOK_AROUND_EVERY_LABELS: Record<keyof typeof LOOK_AROUND_EVERY, string> = {
  "every-4h": "Every 4 hours, 8 AM to 8 PM",
  "every-2h": "Every 2 hours, 8 AM to 8 PM",
  "twice-daily": "Twice a day, 8 AM and 1 PM",
  mornings: "Each morning at 8 AM",
};

/** Look around: a read-only run of the bot that leaves Suggestions for its owner. */
export const BotLookAround = Schema.Struct({
  on: Schema.Boolean,
  every: Schema.Literals(["every-4h", "every-2h", "twice-daily", "mornings"]),
  weekdaysOnly: Schema.Boolean,
  /** What to look for, in the owner's words; empty means anything waiting on them. */
  focus: Schema.String.check(Schema.isMaxLength(500)),
});
export type BotLookAround = typeof BotLookAround.Type;

/** Tidy-up: the bot tidies its own MEMORY.md between 3 and 8 AM. */
export const BotTidyUp = Schema.Struct({
  on: Schema.Boolean,
  every: Schema.Literals(["night", "week"]),
});
export type BotTidyUp = typeof BotTidyUp.Type;

const LOOK_AROUND_DEFAULTS: BotLookAround = {
  on: true,
  every: "every-4h",
  weekdaysOnly: true,
  focus: "",
};
const TIDY_UP_DEFAULTS: BotTidyUp = { on: true, every: "night" };

/** Absent means on with the defaults, as in Orca. */
export const botLookAround = (bot: Pick<Bot, "lookAround">) =>
  bot.lookAround ?? LOOK_AROUND_DEFAULTS;
export const botTidyUp = (bot: Pick<Bot, "tidyUp">) => bot.tidyUp ?? TIDY_UP_DEFAULTS;

/**
 * The bot's own Feishu (or Lark) self-built app. Events arrive over the app's long connection, so
 * no public address is needed. `appSecret` is kept in the secret store and redacted for clients.
 */
export const BotFeishu = Schema.Struct({
  enabled: Schema.Boolean,
  domain: Schema.Literals(["feishu", "lark"]),
  appId: Schema.String,
  appSecret: SettingsSecretValue.pipe(
    Schema.withDecodingDefault(Effect.succeed("")),
    Schema.annotateKey({ settingsSecret: true }),
  ),
  /** Open ids allowed to ask; anyone else is told their id so the owner can add it. */
  allowedOpenIds: Schema.Array(TrimmedNonEmptyString),
});
export type BotFeishu = typeof BotFeishu.Type;

export const Bot = Schema.Struct({
  id: TrimmedNonEmptyString,
  name: BotName,
  /** The home's name under `<baseDir>/bots`, reserved at create; never a path. */
  folder: BotFolder,
  /** The T4 project whose workspace root is the home folder. */
  projectId: ProjectId,
  avatar: Schema.String.pipe(Schema.withDecodingDefault(Effect.succeed(DEFAULT_BOT_AVATAR))),
  lookAround: Schema.optional(BotLookAround),
  tidyUp: Schema.optional(BotTidyUp),
  feishu: Schema.optional(BotFeishu),
  /** Open items waiting on the owner; kept by the item service for the sidebar. */
  needsYou: Schema.optional(Schema.Int),
  /** Its Home Chat: where mail from other bots lands by default. */
  homeThreadId: Schema.optional(ThreadId),
  /** Threads outside its home its chats started or messaged (its workers), newest last. */
  workers: Schema.optional(
    Schema.Array(Schema.Struct({ threadId: ThreadId, parentThreadId: ThreadId })),
  ),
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
  lookAround: Schema.optional(BotLookAround),
  tidyUp: Schema.optional(BotTidyUp),
  /** Null unlinks the Feishu app. */
  feishu: Schema.optional(Schema.NullOr(BotFeishu)),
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

/** A next step a look-around run left for the owner. */
export const BotSuggestion = Schema.Struct({
  id: Schema.Int,
  botId: TrimmedNonEmptyString,
  title: Schema.String,
  why: Schema.String,
  /** The message the owner would send the bot to do it; Start sends it to a new chat. */
  ask: Schema.String,
  link: Schema.String,
  state: Schema.Literals(["open", "started", "dismissed"]),
  createdAt: IsoDateTime,
});
export type BotSuggestion = typeof BotSuggestion.Type;

export const BotSuggestionsListInput = Schema.Struct({
  botId: Schema.optional(TrimmedNonEmptyString),
});
export type BotSuggestionsListInput = typeof BotSuggestionsListInput.Type;

export const BotSuggestionActInput = Schema.Struct({
  id: Schema.Int,
  action: Schema.Literals(["start", "dismiss"]),
});
export type BotSuggestionActInput = typeof BotSuggestionActInput.Type;

export const BotRunUpkeepInput = Schema.Struct({
  id: TrimmedNonEmptyString,
  kind: Schema.Literals(["look", "tidy"]),
});
export type BotRunUpkeepInput = typeof BotRunUpkeepInput.Type;

export const BotFeishuConnectResult = Schema.Struct({
  /** Open in Feishu (or render as a QR code) to create and confirm the bot's app. */
  url: Schema.String,
  expireIn: Schema.Number,
});
export type BotFeishuConnectResult = typeof BotFeishuConnectResult.Type;

/** Who answers the owner's posts in a group: every member, only the ones @-mentioned, or one bot. */
export const BotGroupReplyMode = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("all") }),
  Schema.Struct({ kind: Schema.Literal("mentions") }),
  Schema.Struct({ kind: Schema.Literal("bot"), botId: TrimmedNonEmptyString }),
]);
export type BotGroupReplyMode = typeof BotGroupReplyMode.Type;

/** A room where the owner and several bots talk (Orca's bot groups). */
export const BotGroup = Schema.Struct({
  id: TrimmedNonEmptyString,
  name: BotName,
  botIds: Schema.Array(TrimmedNonEmptyString),
  replyMode: BotGroupReplyMode,
  createdAt: IsoDateTime,
});
export type BotGroup = typeof BotGroup.Type;

export const BotGroupPost = Schema.Struct({
  id: Schema.Int,
  groupId: TrimmedNonEmptyString,
  /** "owner", or the id of the bot that posted. */
  author: Schema.String,
  text: Schema.String,
  createdAt: IsoDateTime,
});
export type BotGroupPost = typeof BotGroupPost.Type;

export const BotGroupRoom = Schema.Struct({
  posts: Schema.Array(BotGroupPost),
  /** Each member's chat for this group, once it has one; a running chat means it is answering. */
  members: Schema.Array(Schema.Struct({ botId: Schema.String, threadId: Schema.NullOr(ThreadId) })),
});
export type BotGroupRoom = typeof BotGroupRoom.Type;

export const BotGroupCreateInput = Schema.Struct({
  name: BotName,
  botIds: Schema.Array(TrimmedNonEmptyString).check(Schema.isMinLength(1)),
  replyMode: Schema.optional(BotGroupReplyMode),
});
export type BotGroupCreateInput = typeof BotGroupCreateInput.Type;

export const BotGroupUpdateInput = Schema.Struct({
  id: TrimmedNonEmptyString,
  name: Schema.optional(BotName),
  botIds: Schema.optional(Schema.Array(TrimmedNonEmptyString).check(Schema.isMinLength(1))),
  replyMode: Schema.optional(BotGroupReplyMode),
});
export type BotGroupUpdateInput = typeof BotGroupUpdateInput.Type;

export const BotGroupRoomInput = Schema.Struct({
  id: TrimmedNonEmptyString,
  /** Only posts after this id; omitted reads the latest page. */
  after: Schema.optional(Schema.Int),
});
export type BotGroupRoomInput = typeof BotGroupRoomInput.Type;

export const BotGroupPostInput = Schema.Struct({
  id: TrimmedNonEmptyString,
  text: TrimmedNonEmptyString,
});
export type BotGroupPostInput = typeof BotGroupPostInput.Type;

/** `@Name` mentions of these bots in `text`, by id; a name ends at the next non-letter, non-digit. */
export function mentionedBotIds(
  text: string,
  bots: ReadonlyArray<{ readonly id: string; readonly name: string }>,
): string[] {
  const lowered = text.toLowerCase();
  return bots
    .filter((bot) => {
      const name = `@${bot.name.toLowerCase()}`;
      for (let at = lowered.indexOf(name); at !== -1; at = lowered.indexOf(name, at + 1)) {
        const next = lowered.slice(at + name.length, at + name.length + 1);
        if (next === "" || !/[\p{L}\p{N}_]/u.test(next)) return true;
      }
      return false;
    })
    .map((bot) => bot.id);
}

/** One MCP server a bot's chats get: its own (on its home project) or this machine's, inherited. */
export const BotTool = Schema.Struct({
  name: Schema.String,
  source: Schema.Literals(["bot", "machine"]),
  enabled: Schema.Boolean,
  /** A URL, or the command line that starts it. */
  target: Schema.String,
});
export type BotTool = typeof BotTool.Type;

export const BotToolChange = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("remove") }),
  /** Switches the bot's own server, or one it inherits, on or off for the bot. */
  Schema.Struct({ kind: Schema.Literal("enabled"), enabled: Schema.Boolean }),
  Schema.Struct({ kind: Schema.Literal("http"), url: TrimmedNonEmptyString }),
  Schema.Struct({
    kind: Schema.Literal("stdio"),
    command: TrimmedNonEmptyString,
    args: Schema.Array(Schema.String),
  }),
]);
export type BotToolChange = typeof BotToolChange.Type;

export const BotToolSetInput = Schema.Struct({
  id: TrimmedNonEmptyString,
  name: McpServerName,
  change: BotToolChange,
});
export type BotToolSetInput = typeof BotToolSetInput.Type;

/** A built-in bot template (Orca's catalog): its SOUL.md seed, skills and first-chat setup. */
export const BotTemplate = Schema.Struct({
  id: Schema.String,
  category: Schema.String,
  name: Schema.String,
  line: Schema.String,
  firstChat: Schema.String,
  watches: Schema.String,
  does: Schema.String,
  reports: Schema.String,
  connectors: Schema.Array(Schema.String),
  skills: Schema.Array(Schema.String),
  schedules: Schema.Array(
    Schema.Struct({ when: Schema.String, what: Schema.String, prompt: Schema.String }),
  ),
  events: Schema.Array(Schema.Struct({ name: Schema.String, prompt: Schema.String })),
  needsSetup: Schema.optional(Schema.String),
  example: Schema.Array(Schema.String),
});
export type BotTemplate = typeof BotTemplate.Type;

/**
 * A shared bot: what makes it this bot, never what it learned or holds. Memory, chats and secrets stay
 * with the sharer; a tool comes as its address or command only.
 */
export const BotPackage = Schema.Struct({
  format: Schema.Literal("t4code.bot"),
  version: Schema.Literal(1),
  name: BotName,
  avatar: Schema.String,
  soul: Schema.String,
  skills: Schema.Array(Schema.Struct({ name: TrimmedNonEmptyString, text: Schema.String })),
  tools: Schema.Array(Schema.Struct({ name: McpServerName, target: TrimmedNonEmptyString })),
  lookAround: Schema.optional(BotLookAround),
  tidyUp: Schema.optional(BotTidyUp),
  /** Notes for the new bot's first chat: what is left to set up. */
  setup: Schema.optional(Schema.String),
});
export type BotPackage = typeof BotPackage.Type;

export const BotFromTemplateInput = Schema.Struct({
  templateId: TrimmedNonEmptyString,
  name: Schema.optional(Schema.String),
  /** The template's skills to keep; omitted keeps them all. */
  skills: Schema.optional(Schema.Array(Schema.String)),
  modelSelection: Schema.optional(Schema.NullOr(ModelSelection)),
});
export type BotFromTemplateInput = typeof BotFromTemplateInput.Type;

export const BotImportPackageInput = Schema.Struct({
  /** A `.t4bot.json` file's text. */
  json: Schema.String,
});
export type BotImportPackageInput = typeof BotImportPackageInput.Type;

/** A bot another app keeps on this machine, to be brought over by a bot that reads its files. */
export const BotImportSource = Schema.Struct({
  app: Schema.Literals(["OpenClaw", "Hermes"]),
  name: Schema.String,
  folder: Schema.String,
});
export type BotImportSource = typeof BotImportSource.Type;
