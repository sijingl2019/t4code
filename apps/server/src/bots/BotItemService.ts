/**
 * Bot items (ported from Orca's bot-items): what a bot is doing for its owner and what it needs from
 * them. Self-created `t4_bot_*` tables in statev2.sqlite, outside `persistence/Migrations`, so upstream
 * migration numbers never collide. The owner's comments and status changes are mailed to the item's chat.
 */
import { CommandId, MessageId, ThreadId } from "@t3tools/contracts/baseSchemas";
import {
  BotError,
  isOpenBotItemStatus,
  BotItemAsk,
  BotItemLink,
  type BotItem,
  type BotItemDetails,
  type BotItemEvent,
  type BotItemStatus,
} from "@t3tools/contracts/bots";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as SqlClient from "effect/sql/SqlClient";

import * as ThreadManagementService from "../orchestration-v2/ThreadManagementService.ts";
import * as ServerSettingsModule from "../serverSettings.ts";

export type BotItemActor = "bot" | "owner";

export interface BotItemPatch {
  readonly status?: BotItemStatus | undefined;
  readonly comment?: string | undefined;
  readonly asks?: ReadonlyArray<BotItemAsk> | undefined;
  readonly waitingOn?: string | undefined;
  readonly title?: string | undefined;
  readonly description?: string | undefined;
  readonly doneMeans?: string | undefined;
  readonly links?: ReadonlyArray<BotItemLink> | undefined;
  /** Refuses the write when the item changed since this version was read. */
  readonly expectedVersion?: number | undefined;
}

export class BotItemService extends Context.Service<
  BotItemService,
  {
    readonly add: (
      botId: string,
      threadId: ThreadId | null,
      input: {
        readonly title: string;
        readonly description?: string | undefined;
        readonly doneMeans?: string | undefined;
      },
    ) => Effect.Effect<BotItem, BotError>;
    readonly list: (input: {
      readonly botId?: string | undefined;
      readonly includeClosed?: boolean | undefined;
    }) => Effect.Effect<ReadonlyArray<BotItem>, BotError>;
    readonly get: (botId: string, number: number) => Effect.Effect<BotItemDetails, BotError>;
    readonly update: (
      botId: string,
      number: number,
      actor: BotItemActor,
      patch: BotItemPatch,
    ) => Effect.Effect<BotItem, BotError>;
  }
>()("t3/bots/BotItemService") {}

const fail = (cause: unknown) =>
  new BotError({ message: cause instanceof Error ? cause.message : String(cause) });

const STATUS_LABEL: Record<BotItemStatus, string> = {
  planned: "Planned",
  working: "In progress",
  waiting: "Waiting",
  needs_you: "Needs you",
  done: "Done",
  canceled: "Canceled",
};

interface ItemRow {
  readonly bot_id: string;
  readonly number: number;
  readonly title: string;
  readonly description: string;
  readonly done_means: string;
  readonly status: string;
  readonly waiting_on: string;
  readonly thread_id: string | null;
  readonly asks_json: string;
  readonly links_json: string;
  readonly version: number;
  readonly created_at: string;
  readonly updated_at: string;
}

interface EventRow {
  readonly id: number;
  readonly kind: string;
  readonly actor: string;
  readonly text: string;
  readonly status: string | null;
  readonly created_at: string;
}

const AsksJson = Schema.fromJsonString(Schema.Array(BotItemAsk));
const LinksJson = Schema.fromJsonString(Schema.Array(BotItemLink));
const decodeAsks = Schema.decodeUnknownOption(AsksJson);
const decodeLinks = Schema.decodeUnknownOption(LinksJson);
const encodeAsksJson = Schema.encodeEffect(AsksJson);
const encodeLinksJson = Schema.encodeEffect(LinksJson);
const encodeAsks = (asks: ReadonlyArray<BotItemAsk>) =>
  encodeAsksJson(asks).pipe(Effect.mapError(fail));
const encodeLinks = (links: ReadonlyArray<BotItemLink>) =>
  encodeLinksJson(links).pipe(Effect.mapError(fail));

const toItem = (row: ItemRow): BotItem => ({
  botId: row.bot_id,
  number: row.number,
  title: row.title,
  description: row.description,
  doneMeans: row.done_means,
  status: row.status as BotItemStatus,
  waitingOn: row.waiting_on,
  threadId: row.thread_id === null ? null : ThreadId.make(row.thread_id),
  asks: Option.getOrElse(decodeAsks(row.asks_json), () => []),
  links: Option.getOrElse(decodeLinks(row.links_json), () => []),
  version: row.version,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const toEvent = (row: EventRow): BotItemEvent => ({
  id: row.id,
  kind: row.kind as BotItemEvent["kind"],
  actor: row.actor as BotItemEvent["actor"],
  text: row.text,
  ...(row.status === null ? {} : { status: row.status as BotItemStatus }),
  createdAt: row.created_at,
});

/** What the owner did, as the item's chat reads it. Quoted: the owner's words, not Orca rules. */
function botItemMailText(item: BotItem, what: string, text: string): string {
  return [
    `[T4 item mail] Your owner ${what} item ${item.number} "${item.title}" (now ${STATUS_LABEL[item.status]}).`,
    ...(text ? ["", ...text.split("\n").map((line) => `> ${line}`)] : []),
    "",
    "Answer on the item with t4_bot_item_comment, not here. Then, unless a chat message still waits on an answer, make your final message only NO_REPLY.",
  ].join("\n");
}

export const layer = Layer.effect(
  BotItemService,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const threads = yield* ThreadManagementService.ThreadManagementService;
    const random = yield* SecureRandom.SecureRandom;
    const settingsService = yield* ServerSettingsModule.ServerSettingsService;

    yield* sql`
      CREATE TABLE IF NOT EXISTS t4_bot_items (
        bot_id TEXT NOT NULL,
        number INTEGER NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        done_means TEXT NOT NULL,
        status TEXT NOT NULL,
        waiting_on TEXT NOT NULL,
        thread_id TEXT,
        asks_json TEXT NOT NULL,
        links_json TEXT NOT NULL,
        version INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (bot_id, number)
      )
    `.pipe(Effect.orDie);
    yield* sql`
      CREATE TABLE IF NOT EXISTS t4_bot_item_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        bot_id TEXT NOT NULL,
        number INTEGER NOT NULL,
        kind TEXT NOT NULL,
        actor TEXT NOT NULL,
        text TEXT NOT NULL,
        status TEXT,
        created_at TEXT NOT NULL
      )
    `.pipe(Effect.orDie);
    yield* sql`
      CREATE INDEX IF NOT EXISTS t4_bot_item_events_item
      ON t4_bot_item_events (bot_id, number, id)
    `.pipe(Effect.orDie);

    const now = DateTime.now.pipe(Effect.map(DateTime.formatIso));

    const readItem = (botId: string, number: number) =>
      sql<ItemRow>`SELECT * FROM t4_bot_items WHERE bot_id = ${botId} AND number = ${number}`.pipe(
        Effect.mapError(fail),
        Effect.flatMap((rows) =>
          rows[0] === undefined
            ? Effect.fail(fail(`Item ${number} was not found.`))
            : Effect.succeed(toItem(rows[0])),
        ),
      );

    const appendEvent = (
      item: Pick<BotItem, "botId" | "number">,
      kind: BotItemEvent["kind"],
      actor: BotItemActor,
      text: string,
      status: BotItemStatus | null,
      at: string,
    ) =>
      sql`
        INSERT INTO t4_bot_item_events (bot_id, number, kind, actor, text, status, created_at)
        VALUES (${item.botId}, ${item.number}, ${kind}, ${actor}, ${text}, ${status}, ${at})
      `.pipe(Effect.mapError(fail));

    /** The bot's count of items waiting on the owner, kept on its settings record for the sidebar. */
    const syncNeedsYou = Effect.fn("BotItemService.syncNeedsYou")(
      function* (botId: string) {
        const [row] = yield* sql<{ readonly n: number }>`
          SELECT COUNT(*) AS n FROM t4_bot_items WHERE bot_id = ${botId} AND status = 'needs_you'
        `;
        const count = row?.n ?? 0;
        const settings = yield* settingsService.getSettings;
        const bot = settings.bots.find((entry) => entry.id === botId);
        if (bot === undefined || (bot.needsYou ?? 0) === count) return;
        yield* settingsService.updateSettings({
          bots: settings.bots.map((entry) =>
            entry.id === botId ? { ...entry, needsYou: count } : entry,
          ),
        });
      },
      Effect.catchCause((cause) => Effect.logWarning("Bot needs-you count failed", { cause })),
    );

    const add: BotItemService["Service"]["add"] = Effect.fn("BotItemService.add")(
      function* (botId, threadId, input) {
        const at = yield* now;
        const item = yield* sql
          .withTransaction(
            Effect.gen(function* () {
              const [row] = yield* sql<{ readonly next: number }>`
                SELECT COALESCE(MAX(number), 0) + 1 AS next FROM t4_bot_items WHERE bot_id = ${botId}
              `;
              const number = row?.next ?? 1;
              yield* sql`
                INSERT INTO t4_bot_items (bot_id, number, title, description, done_means, status,
                  waiting_on, thread_id, asks_json, links_json, version, created_at, updated_at)
                VALUES (${botId}, ${number}, ${input.title}, ${input.description ?? ""},
                  ${input.doneMeans ?? ""}, 'working', '', ${threadId}, '[]', '[]', 1, ${at}, ${at})
              `;
              return number;
            }),
          )
          .pipe(
            Effect.mapError(fail),
            Effect.flatMap((number) => readItem(botId, number)),
          );
        yield* appendEvent(item, "created", "bot", input.title, item.status, at);
        return item;
      },
    );

    const list: BotItemService["Service"]["list"] = Effect.fn("BotItemService.list")(
      function* (input) {
        const rows = yield* sql<ItemRow>`
          SELECT * FROM t4_bot_items
          WHERE (${input.botId ?? null} IS NULL OR bot_id = ${input.botId ?? null})
          ORDER BY updated_at DESC
        `.pipe(Effect.mapError(fail));
        const items = rows.map(toItem);
        return input.includeClosed === true
          ? items
          : items.filter((item) => isOpenBotItemStatus(item.status));
      },
    );

    const get: BotItemService["Service"]["get"] = Effect.fn("BotItemService.get")(
      function* (botId, number) {
        const item = yield* readItem(botId, number);
        const rows = yield* sql<EventRow>`
          SELECT id, kind, actor, text, status, created_at FROM t4_bot_item_events
          WHERE bot_id = ${botId} AND number = ${number}
          ORDER BY id DESC LIMIT 100
        `.pipe(Effect.mapError(fail));
        return { item, events: rows.map(toEvent).toReversed() };
      },
    );

    /** Owner actions reach the item's chat as a queued message; a gone chat just misses it. */
    const mailOwnerAction = Effect.fn("BotItemService.mailOwnerAction")(function* (
      item: BotItem,
      what: string,
      text: string,
    ) {
      if (item.threadId === null) return;
      const shell = yield* threads.getThreadShell(item.threadId).pipe(Effect.mapError(fail));
      if (shell === null || shell.deletedAt !== null) return;
      const id = yield* random.uuidV4();
      yield* threads
        .sendToThread({
          projectId: shell.projectId,
          commandId: CommandId.make(`bot-item-mail:${id}`),
          threadId: item.threadId,
          messageId: MessageId.make(`bot-item-mail:${id}`),
          text: botItemMailText(item, what, text),
          attachments: [],
          mode: "queue",
          createdBy: "system",
          creationSource: "server",
        })
        .pipe(Effect.mapError(fail));
    });

    const update: BotItemService["Service"]["update"] = Effect.fn("BotItemService.update")(
      function* (botId, number, actor, patch) {
        const before = yield* readItem(botId, number);
        if (patch.expectedVersion !== undefined && patch.expectedVersion !== before.version) {
          return yield* fail(
            `Item ${number} changed since version ${patch.expectedVersion} (now ${before.version}); read it again.`,
          );
        }
        const editsFields =
          patch.title !== undefined ||
          patch.description !== undefined ||
          patch.doneMeans !== undefined ||
          patch.asks !== undefined;
        if (!isOpenBotItemStatus(before.status) && editsFields && patch.status === undefined) {
          return yield* fail(`Item ${number} is closed; reopen it with a status first.`);
        }
        // An owner's comment answers the open questions and hands the work back to the bot.
        const answers = actor === "owner" && patch.comment !== undefined && before.asks.length > 0;
        const status =
          patch.status ??
          (answers ||
          (actor === "owner" && patch.comment !== undefined && before.status === "needs_you")
            ? "working"
            : before.status);
        const asks = patch.asks ?? (answers || status !== "needs_you" ? [] : before.asks);
        const links = patch.links
          ? [
              ...before.links,
              ...patch.links.filter(
                (link) => !before.links.some((l) => l.kind === link.kind && l.ref === link.ref),
              ),
            ]
          : before.links;
        const at = yield* now;
        yield* sql`
          UPDATE t4_bot_items SET
            title = ${patch.title ?? before.title},
            description = ${patch.description ?? before.description},
            done_means = ${patch.doneMeans ?? before.doneMeans},
            status = ${status},
            waiting_on = ${status === "waiting" ? (patch.waitingOn ?? before.waitingOn) : ""},
            asks_json = ${yield* encodeAsks(asks)},
            links_json = ${yield* encodeLinks(links)},
            version = version + 1,
            updated_at = ${at}
          WHERE bot_id = ${botId} AND number = ${number}
        `.pipe(Effect.mapError(fail));
        if (status !== before.status) {
          const note = status === "waiting" ? (patch.waitingOn ?? "") : "";
          yield* appendEvent(before, "status", actor, note, status, at);
        }
        if (patch.comment !== undefined) {
          yield* appendEvent(before, "comment", actor, patch.comment, null, at);
        }
        if (patch.asks !== undefined && patch.asks.length > 0) {
          const text = patch.asks
            .map((ask) => [ask.question, ...ask.options.map((o) => `- ${o}`)].join("\n"))
            .join("\n\n");
          yield* appendEvent(before, "comment", actor, text, null, at);
        }
        if (editsFields && patch.asks === undefined) {
          yield* appendEvent(before, "edit", actor, patch.title ?? "", null, at);
        }
        if (links.length > before.links.length) {
          const added = links.slice(before.links.length).map((link) => link.ref);
          yield* appendEvent(before, "link", actor, added.join("\n"), null, at);
        }
        const after = yield* readItem(botId, number);
        if (actor === "owner") {
          const what =
            patch.comment !== undefined ? "commented on" : `moved to ${STATUS_LABEL[after.status]}`;
          yield* mailOwnerAction(after, what, patch.comment ?? "").pipe(
            Effect.catchCause((cause) => Effect.logWarning("Bot item mail failed", { cause })),
          );
        }
        if (after.status !== before.status) yield* syncNeedsYou(botId);
        return after;
      },
    );

    return BotItemService.of({ add, list, get, update });
  }),
);
