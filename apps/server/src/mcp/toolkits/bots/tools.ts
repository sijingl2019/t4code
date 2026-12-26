import { TrimmedNonEmptyString } from "@t3tools/contracts/baseSchemas";
import {
  BotItem,
  BotItemAsk,
  BotItemDetails,
  BotItemStatus,
  BotSuggestion,
} from "@t3tools/contracts/bots";
import { IssueAutoDevCandidate, IssueAutoDevDispatch } from "@t3tools/contracts/issues";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import * as Schema from "effect/Schema";
import * as McpSchema from "effect/ai/McpSchema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";

import * as BotItemService from "../../../bots/BotItemService.ts";
import * as BotUpkeep from "../../../bots/BotUpkeep.ts";
import * as BotAsks from "../../../bots/BotAsks.ts";
import * as BotMail from "../../../bots/BotMail.ts";
import * as BotPackages from "../../../bots/BotPackages.ts";
import * as FeishuConnector from "../../../bots/FeishuConnector.ts";
import * as TrackerIssues from "../../../issues/IssueService.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as ServerSettingsModule from "../../../serverSettings.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const shared = {
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
    ServerSettingsModule.ServerSettingsService,
    BotItemService.BotItemService,
    BotUpkeep.BotUpkeep,
    FeishuConnector.FeishuConnector,
    BotMail.BotMail,
    BotAsks.BotAsks,
    BotPackages.BotPackages,
    TrackerIssues.IssueService,
  ],
};

const ItemNumber = Schema.Int.annotate({ description: "The item's number." });

const BotItemAddTool = Tool.make("t4_bot_item_add", {
  ...shared,
  success: BotItem,
  description:
    "Bots only. Add an item for one deliverable or decision your owner cares about; this chat owns it. Starts In progress.",
  parameters: Schema.Struct({
    title: TrimmedNonEmptyString,
    doneMeans: Schema.optional(Schema.String),
    description: Schema.optional(Schema.String),
  }),
})
  .annotate(Tool.Title, "Add bot item")
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients)
  .annotate(Tool.Destructive, false);

const BotItemListTool = Tool.make("t4_bot_item_list", {
  ...shared,
  success: Schema.Array(BotItem),
  description: "Bots only. Your open items; `all` adds done and canceled ones.",
  parameters: Schema.Struct({ all: Schema.optional(Schema.Boolean) }),
})
  .annotate(Tool.Title, "List bot items")
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients)
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true);

const BotItemShowTool = Tool.make("t4_bot_item_show", {
  ...shared,
  success: BotItemDetails,
  description: "Bots only. One item with its comments and history, and its `version`.",
  parameters: Schema.Struct({ number: ItemNumber }),
})
  .annotate(Tool.Title, "Show bot item")
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients)
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true);

const BotItemSetTool = Tool.make("t4_bot_item_set", {
  ...shared,
  success: BotItem,
  description:
    "Bots only. Change an item. `status` needs_you with `asks` puts questions to your owner (one decision each, options become buttons); waiting needs `waitingOn`; done when its done-means is met; canceled with a `comment` saying why. `comment` adds a comment. Pass `expectedVersion` from t4_bot_item_show when the update depends on what you read.",
  parameters: Schema.Struct({
    number: ItemNumber,
    status: Schema.optional(BotItemStatus),
    comment: Schema.optional(TrimmedNonEmptyString),
    asks: Schema.optional(Schema.Array(BotItemAsk)),
    waitingOn: Schema.optional(TrimmedNonEmptyString),
    title: Schema.optional(TrimmedNonEmptyString),
    description: Schema.optional(Schema.String),
    doneMeans: Schema.optional(Schema.String),
    expectedVersion: Schema.optional(Schema.Int),
  }),
})
  .annotate(Tool.Title, "Set bot item")
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients)
  .annotate(Tool.Destructive, false);

const BotItemLinkTool = Tool.make("t4_bot_item_link", {
  ...shared,
  success: BotItem,
  description:
    "Bots only. Link an item to the threads working on it (thread ids), pull requests or pages (URLs), or files (absolute paths).",
  parameters: Schema.Struct({
    number: ItemNumber,
    refs: Schema.Array(TrimmedNonEmptyString),
  }),
})
  .annotate(Tool.Title, "Link bot item")
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true);

const BotSuggestTool = Tool.make("t4_bot_suggest", {
  ...shared,
  success: BotSuggestion,
  description:
    "Bots, in a look-around run only. Add a next step to your owner's Suggestions; the same title updates it.",
  parameters: Schema.Struct({
    title: TrimmedNonEmptyString,
    why: TrimmedNonEmptyString,
    ask: TrimmedNonEmptyString,
    link: Schema.optional(Schema.String),
  }),
})
  .annotate(Tool.Title, "Suggest next step")
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true);

const FeishuSendTool = Tool.make("t4_feishu_send", {
  ...shared,
  success: Schema.Struct({ messageIds: Schema.Array(Schema.String) }),
  description:
    "Bots only. Post to Feishu as yourself: Markdown `text` and/or local `files` (images show inline). Without `to`, it goes to the Feishu conversation this chat answers; `to` is a chat id (t4_feishu_chats), a person's open id or their email.",
  parameters: Schema.Struct({
    to: Schema.optional(TrimmedNonEmptyString),
    text: Schema.optional(Schema.String),
    files: Schema.optional(Schema.Array(TrimmedNonEmptyString)),
  }),
})
  .annotate(Tool.Title, "Post to Feishu")
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients)
  .annotate(Tool.Destructive, false);

const FeishuChatsTool = Tool.make("t4_feishu_chats", {
  ...shared,
  success: Schema.Array(Schema.Struct({ chatId: Schema.String, name: Schema.String })),
  description:
    "Bots only. The Feishu groups your app is in, with their chat ids for t4_feishu_send.",
})
  .annotate(Tool.Title, "Feishu chats")
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients)
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true);

const BotListTool = Tool.make("t4_bot_list", {
  ...shared,
  success: Schema.Array(
    Schema.Struct({ name: Schema.String, avatar: Schema.String, about: Schema.String }),
  ),
  description: "Bots only. The bots here and what each is for, to hand a job to or ask.",
})
  .annotate(Tool.Title, "List bots")
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients)
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true);

const BotSendTool = Tool.make("t4_bot_send", {
  ...shared,
  success: Schema.Struct({ bot: Schema.String, threadId: Schema.String }),
  description:
    'Bots only. Mail another bot (or yourself) by name: `handoff` gives it the job, `question` asks for input (it answers here), `answer` replies to a question, `status` records progress. Lands in its Home Chat; `chat: "new"` starts a chat titled `subject`, a thread id picks one of its chats, `item` the chat owning that item of its.',
  parameters: Schema.Struct({
    to: TrimmedNonEmptyString,
    type: Schema.Literals(["handoff", "question", "answer", "status"]),
    subject: TrimmedNonEmptyString,
    text: TrimmedNonEmptyString,
    chat: Schema.optional(TrimmedNonEmptyString),
    item: Schema.optional(Schema.Int),
  }),
})
  .annotate(Tool.Title, "Mail a bot")
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients)
  .annotate(Tool.Destructive, false);

const AskTool = Tool.make("t4_ask", {
  ...shared,
  success: Schema.Struct({ threadId: Schema.String, next: Schema.String }),
  description:
    "Ask a bot (`to`: its name or id) or any thread here (`to`: its threadId) a question. Its answer comes back to this chat as a message, summarized. Use it instead of paging through a long thread. Don't wait or poll. `question` must make sense without this chat.",
  parameters: Schema.Struct({ to: TrimmedNonEmptyString, question: TrimmedNonEmptyString }),
})
  .annotate(Tool.Title, "Ask a bot or thread")
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients)
  .annotate(Tool.Destructive, false);

const BotImportReadTool = Tool.make("t4_bot_import_read", {
  ...shared,
  success: Schema.String,
  description:
    "Bots, while bringing over a bot from another app (OpenClaw, Hermes) only. Read one of its files, or list a folder, with secrets left out. Never read that app's files any other way.",
  parameters: Schema.Struct({ path: TrimmedNonEmptyString }),
})
  .annotate(Tool.Title, "Read another app's bot")
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients)
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true);

const TrackerIssuesTool = Tool.make("t4_tracker_issues", {
  ...shared,
  success: Schema.Struct({
    issues: Schema.Array(IssueAutoDevCandidate),
    errors: Schema.Array(Schema.String),
  }),
  description:
    "Bots only. Tracker issues set up for auto development (Settings → Projects → Trackers): assigned to the owner, in a status the tracker shows, in a bound tracker project, description starting with #!t4code or @t4code. Each comes with the T4 project it runs in and its thread, null until started.",
})
  .annotate(Tool.Title, "Tracker auto-dev issues")
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients)
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true);

const TrackerDispatchTool = Tool.make("t4_tracker_dispatch", {
  ...shared,
  success: IssueAutoDevDispatch,
  description:
    "Bots only. Start a thread for every t4_tracker_issues issue without one, in its project with the project's default model. When a run finishes, T4 posts its summary on the issue, commits if the tracker project ticks Commit, and moves its status. Issues never get a second thread.",
})
  .annotate(Tool.Title, "Dispatch tracker issues")
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true);

export const BotsToolkit = Toolkit.make(
  BotItemAddTool,
  BotItemListTool,
  BotItemShowTool,
  BotItemSetTool,
  BotItemLinkTool,
  BotSuggestTool,
  FeishuSendTool,
  FeishuChatsTool,
  BotListTool,
  BotSendTool,
  AskTool,
  BotImportReadTool,
  TrackerIssuesTool,
  TrackerDispatchTool,
);
