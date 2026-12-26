import { botForProject, type BotError, type BotItemLink } from "@t3tools/contracts/bots";
import { type IssueTrackerError } from "@t3tools/contracts/issues";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import * as Effect from "effect/Effect";

import * as BotItemService from "../../../bots/BotItemService.ts";
import * as BotUpkeep from "../../../bots/BotUpkeep.ts";
import * as BotAsks from "../../../bots/BotAsks.ts";
import * as BotMail from "../../../bots/BotMail.ts";
import * as BotPackages from "../../../bots/BotPackages.ts";
import * as FeishuConnector from "../../../bots/FeishuConnector.ts";
import * as TrackerIssues from "../../../issues/IssueService.ts";
import * as ServerSettingsModule from "../../../serverSettings.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { assertTargetWithinLimits, loadCaller, unavailable } from "../../threadAccess.ts";
import { BotsToolkit } from "./tools.ts";

const refused = (error: BotError) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message: error.message });

/** The bot whose home project the calling chat runs in. */
const callingBot = Effect.fn("mcp.bots.callingBot")(function* () {
  const { caller } = yield* loadCaller();
  const settings = yield* (yield* ServerSettingsModule.ServerSettingsService).getSettings.pipe(
    Effect.mapError(unavailable),
  );
  const bot = caller ? botForProject(settings.bots, caller.projectId) : undefined;
  if (caller === undefined || bot === undefined) {
    return yield* new OrchestratorMcpFailure({
      code: "invalid_request",
      message: "Only a bot's chat can use this tool.",
    });
  }
  return { bot, threadId: caller.id };
});

const trackerFailed = (error: IssueTrackerError) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message: error.message });

const linkOf = (ref: string): BotItemLink => ({
  kind: /^https?:\/\//.test(ref) ? "url" : /[\\/]/.test(ref) ? "file" : "thread",
  ref,
});

export const layer = McpToolAccess.toLayer(BotsToolkit, {
  t4_bot_item_add: McpToolAccess.actsAsCaller((input) =>
    Effect.gen(function* () {
      const { bot, threadId } = yield* callingBot();
      const items = yield* BotItemService.BotItemService;
      return yield* items.add(bot.id, threadId, input).pipe(Effect.mapError(refused));
    }),
  ),
  t4_bot_item_list: McpToolAccess.readsAsCaller((input) =>
    Effect.gen(function* () {
      const { bot } = yield* callingBot();
      const items = yield* BotItemService.BotItemService;
      return yield* items
        .list({ botId: bot.id, includeClosed: input.all })
        .pipe(Effect.mapError(refused));
    }),
  ),
  t4_bot_item_show: McpToolAccess.readsAsCaller((input) =>
    Effect.gen(function* () {
      const { bot } = yield* callingBot();
      const items = yield* BotItemService.BotItemService;
      return yield* items.get(bot.id, input.number).pipe(Effect.mapError(refused));
    }),
  ),
  t4_bot_item_set: McpToolAccess.actsAsCaller(({ number, ...patch }) =>
    Effect.gen(function* () {
      const { bot } = yield* callingBot();
      const items = yield* BotItemService.BotItemService;
      return yield* items.update(bot.id, number, "bot", patch).pipe(Effect.mapError(refused));
    }),
  ),
  t4_bot_item_link: McpToolAccess.actsAsCaller((input) =>
    Effect.gen(function* () {
      const { bot } = yield* callingBot();
      const items = yield* BotItemService.BotItemService;
      return yield* items
        .update(bot.id, input.number, "bot", { links: input.refs.map(linkOf) })
        .pipe(Effect.mapError(refused));
    }),
  ),
  t4_bot_suggest: McpToolAccess.actsAsCaller((input) =>
    Effect.gen(function* () {
      const { bot } = yield* callingBot();
      const upkeep = yield* BotUpkeep.BotUpkeep;
      return yield* upkeep.suggest(bot.id, input).pipe(Effect.mapError(refused));
    }),
  ),
  t4_feishu_send: McpToolAccess.actsAsCaller((input) =>
    Effect.gen(function* () {
      const { bot, threadId } = yield* callingBot();
      const feishu = yield* FeishuConnector.FeishuConnector;
      const messageIds = yield* feishu.send(bot.id, threadId, input).pipe(Effect.mapError(refused));
      return { messageIds: [...messageIds] };
    }),
  ),
  t4_feishu_chats: McpToolAccess.readsAsCaller(() =>
    Effect.gen(function* () {
      const { bot } = yield* callingBot();
      const feishu = yield* FeishuConnector.FeishuConnector;
      return yield* feishu.chats(bot.id).pipe(Effect.mapError(refused));
    }),
  ),
  t4_bot_list: McpToolAccess.readsAsCaller(() =>
    Effect.gen(function* () {
      yield* callingBot();
      const mail = yield* BotMail.BotMail;
      return yield* mail.list().pipe(Effect.mapError(refused));
    }),
  ),
  t4_bot_send: McpToolAccess.actsAsCaller((input) =>
    Effect.gen(function* () {
      const { bot, threadId } = yield* callingBot();
      const mail = yield* BotMail.BotMail;
      return yield* mail.send({ botId: bot.id, threadId }, input).pipe(Effect.mapError(refused));
    }),
  ),
  t4_ask: McpToolAccess.actsAsCaller(({ to, question }) =>
    Effect.gen(function* () {
      const { caller, limits } = yield* loadCaller();
      if (caller === undefined) return yield* unavailable();
      const asks = yield* BotAsks.BotAsks;
      const target = yield* asks.resolve(to).pipe(Effect.mapError(refused));
      if (target.kind === "thread") yield* assertTargetWithinLimits(limits, target.shell);
      const { threadId } = yield* asks.ask(caller, target, question).pipe(Effect.mapError(refused));
      return {
        threadId,
        next: "Asked. Do any other work, then tell the user you asked and end your turn. The answer starts a new turn here.",
      };
    }),
  ),
  t4_bot_import_read: McpToolAccess.readsAsCaller((input) =>
    Effect.gen(function* () {
      yield* callingBot();
      const packages = yield* BotPackages.BotPackages;
      return yield* packages.importRead(input.path).pipe(Effect.mapError(refused));
    }),
  ),
  t4_tracker_issues: McpToolAccess.readsAsCaller(() =>
    Effect.gen(function* () {
      yield* callingBot();
      const issues = yield* TrackerIssues.IssueService;
      const { candidates, errors } = yield* issues.pending().pipe(Effect.mapError(trackerFailed));
      return { issues: candidates, errors };
    }),
  ),
  t4_tracker_dispatch: McpToolAccess.actsAsCaller(() =>
    Effect.gen(function* () {
      yield* callingBot();
      const issues = yield* TrackerIssues.IssueService;
      return yield* issues.dispatch().pipe(Effect.mapError(trackerFailed));
    }),
  ),
});
