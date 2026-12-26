/**
 * Automatic input translation: a composer message sent with `context.translate` reaches the agent in
 * English. The stored message keeps the user's words; what the agent got lives in its own table,
 * outside `persistence/Migrations` so upstream migration numbers never collide.
 */
import {
  type MessageTranslation,
  TranslationError,
  type TranslationLanguage,
  type TranslationService,
  type TranslationSettings,
} from "@t3tools/contracts/translation";
import { collectComposerContextReferences } from "@t3tools/shared/composerContextReferences";
import { collectComposerInlineTokens } from "@t3tools/shared/composerInlineTokens";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as SqlClient from "effect/sql/SqlClient";

import { isSlashCommandMessage } from "../orchestration-v2/ContextHandoffDelivery.ts";
import * as ServerSettingsModule from "../serverSettings.ts";
import { callService, detectLanguage } from "./translate.ts";

// Fenced and inline code, URLs, the Ultrathink prefix, and text that already looks like a placeholder.
const VERBATIM =
  /^Ultrathink:\s*|(`{3,}|~{3,})[\s\S]*?(?:\1|$)|`[^`\n]+`|https?:\/\/[\x21-\x7e]+|\[\[\s*\d+\s*\]\]/gi;
const PLACEHOLDER = /\[\[\s*(\d+)\s*\]\]/g;
const PLACEHOLDER_RULE =
  "The text is a message to someone else: translate it, never answer it. Keep every placeholder like [[0]] exactly as it is.";

/** Swaps what a translator must not touch (code, links, mentions, skills, chips) for `[[n]]`. */
export function protectVerbatim(text: string): {
  readonly text: string;
  readonly parts: ReadonlyArray<string>;
} {
  const ranges = [
    ...Array.from(text.matchAll(VERBATIM), (match) => ({
      start: match.index,
      end: match.index + match[0].length,
    })),
    ...collectComposerContextReferences(text),
    // A mention token ends at whitespace, so one at the end of the text needs some after it.
    ...collectComposerInlineTokens(`${text} `),
  ].toSorted((a, b) => a.start - b.start || b.end - a.end);
  const parts: string[] = [];
  let out = "";
  let at = 0;
  for (const range of ranges) {
    if (range.end <= at) continue;
    // An overlapping range continues the part before it.
    if (range.start < at) {
      parts[parts.length - 1] += text.slice(at, range.end);
    } else {
      out += `${text.slice(at, range.start)}[[${parts.length}]]`;
      parts.push(text.slice(range.start, range.end));
    }
    at = range.end;
  }
  return { text: out + text.slice(at), parts };
}

/** Puts the parts back, or null when the translation lost one. */
export function restoreVerbatim(translated: string, parts: ReadonlyArray<string>): string | null {
  const seen = new Set<number>();
  const text = translated.replace(PLACEHOLDER, (match, digits: string, offset: number) => {
    const index = Number(digits);
    const value = parts[index];
    if (value === undefined) return match;
    seen.add(index);
    // Chinese needs no space beside a mention; English words would run into it.
    const rest = translated.slice(offset + match.length);
    const before = /[\p{L}\p{N}]$/u.test(translated.slice(0, offset)) ? " " : "";
    const after = /^[\p{L}\p{N}]/u.test(rest) && !/\s$/.test(value) ? " " : "";
    return `${before}${value}${after}`;
  });
  return seen.size === parts.length ? text : null;
}

/** The language to translate from, `null` when only the service can tell, or `undefined` for English. */
export function inputLanguage(prose: string): TranslationLanguage | null | undefined {
  // ponytail: unaccented German or Spanish reads as English and is sent as written.
  if (!/[^\P{L}a-zA-Z]/u.test(prose)) return undefined;
  const detected = detectLanguage(prose.replace(/\p{Script=Latin}/gu, ""));
  return detected === "en" ? null : detected;
}

/** Translates one text; when the service loses a placeholder, the prose around them piece by piece. */
async function translateAroundVerbatim(
  service: TranslationService,
  verbatim: ReturnType<typeof protectVerbatim>,
  language: TranslationLanguage | null,
): Promise<string> {
  const call = async (text: string) => {
    const translated = await callService(service, text, language, "en", PLACEHOLDER_RULE);
    if (!translated.trim()) throw new Error("The service returned an empty translation.");
    return translated;
  };
  const whole = restoreVerbatim(await call(verbatim.text), verbatim.parts);
  if (whole !== null) return whole;
  // ponytail: one request per piece; batch them if messages with many chips hit rate limits.
  const pieces = await Promise.all(
    verbatim.text.split(/(\[\[\d+\]\])/).map(async (piece, index) => {
      if (index % 2 === 1 || inputLanguage(piece) === undefined) return piece;
      const [, before = "", prose = "", after = ""] = /^(\s*)([\s\S]*?)(\s*)$/.exec(piece) ?? [];
      return `${before}${(await call(prose)).trim()}${after}`;
    }),
  );
  const joined = restoreVerbatim(pieces.join(""), verbatim.parts);
  if (joined === null) throw new Error("The translation dropped code, a link or a mention.");
  return joined;
}

const translateInput = Effect.fn("Translation.translateInput")(function* (
  settings: TranslationSettings,
  source: string,
) {
  const none = { text: null, service: null, error: null };
  const verbatim = protectVerbatim(source);
  const language = inputLanguage(verbatim.text.replace(PLACEHOLDER, ""));
  if (language === undefined) return none;
  const services = settings.services.filter((service) => service.enabled);
  if (services.length === 0) return { ...none, error: "No translation service is enabled." };
  const errors: string[] = [];
  for (const service of services) {
    const result = yield* Effect.promise(() =>
      translateAroundVerbatim(service, verbatim, language).then(
        (text) => ({ text }),
        (error: unknown) => ({ error: error instanceof Error ? error.message : String(error) }),
      ),
    );
    const name = service.name || service.id;
    if ("text" in result) return { text: result.text, service: name, error: null };
    errors.push(`${name}: ${result.error}`);
  }
  return { ...none, error: errors.join("\n") };
});

type Row = {
  readonly source: string;
  readonly text: string | null;
  readonly service: string | null;
  readonly error: string | null;
};

const readRow = Effect.fnUntraced(function* (sql: SqlClient.SqlClient, messageId: string) {
  yield* sql`
    CREATE TABLE IF NOT EXISTS t4_message_translations (
      message_id TEXT PRIMARY KEY,
      source TEXT NOT NULL,
      text TEXT,
      service TEXT,
      error TEXT,
      created_at TEXT NOT NULL
    )
  `;
  const rows = yield* sql<Row>`
    SELECT source, text, service, error FROM t4_message_translations WHERE message_id = ${messageId}
  `;
  return rows[0] ?? null;
});

/** What the agent got for a message, or null while it has not been handed over. */
export const readMessageTranslation = Effect.fn("Translation.readMessage")(
  function* (sql: SqlClient.SqlClient, messageId: string) {
    const row = yield* readRow(sql, messageId);
    return row === null
      ? null
      : ({ text: row.text, service: row.service, error: row.error } satisfies MessageTranslation);
  },
  Effect.mapError((cause) => new TranslationError({ detail: String(cause) })),
);

const saveRow = Effect.fnUntraced(function* (
  sql: SqlClient.SqlClient,
  messageId: string,
  source: string,
  result: MessageTranslation,
) {
  const now = DateTime.formatIso(yield* DateTime.now);
  yield* sql`
    INSERT OR REPLACE INTO t4_message_translations
      (message_id, source, text, service, error, created_at)
    VALUES (${messageId}, ${source}, ${result.text}, ${result.service}, ${result.error}, ${now})
  `;
});

// Kept by text, not message id: several models can get one message, and a side chat picks its own id.
const preparedId = (text: string) => `prepared:${text}`;

/** Translates a message before it is sent, so a failure can keep it in the composer. */
export const prepareMessageTranslation = Effect.fn("Translation.prepareMessage")(
  function* (sql: SqlClient.SqlClient, settings: TranslationSettings, text: string) {
    if (isSlashCommandMessage({ role: "user", text })) {
      return { text: null, service: null, error: null } satisfies MessageTranslation;
    }
    const result: MessageTranslation = yield* translateInput(settings, text);
    if (result.text !== null) {
      yield* readRow(sql, preparedId(text));
      const dayAgo = DateTime.formatIso(DateTime.subtract(yield* DateTime.now, { days: 1 }));
      yield* sql`
        DELETE FROM t4_message_translations
        WHERE message_id LIKE 'prepared:%' AND created_at < ${dayAgo}
      `;
      yield* saveRow(sql, preparedId(text), text, result);
    }
    return result;
  },
  Effect.mapError((cause) => new TranslationError({ detail: String(cause) })),
);

export interface TranslatableMessage {
  readonly id?: string | undefined;
  /** Set on a turn item, whose own `id` is not the message's. */
  readonly messageId?: string | undefined;
  readonly text: string;
  readonly context?: { readonly translate?: boolean | undefined } | null | undefined;
}

/** The text of a message as the agent reads it. Any failure sends the user's own words. */
export const makeInputTranslator = Effect.gen(function* () {
  // Optional, so the upstream services that use this keep their own requirements.
  const settingsService = yield* Effect.serviceOption(ServerSettingsModule.ServerSettingsService);
  const sqlClient = yield* Effect.serviceOption(SqlClient.SqlClient);

  return Effect.fn("Translation.input")(function* (message: TranslatableMessage) {
    const messageId = message.messageId ?? message.id;
    if (
      message.context?.translate !== true ||
      messageId === undefined ||
      Option.isNone(settingsService) ||
      Option.isNone(sqlClient) ||
      isSlashCommandMessage({ role: "user", text: message.text })
    ) {
      return message.text;
    }
    const sql = sqlClient.value;
    return yield* Effect.gen(function* () {
      // A restarted turn sends the message again; it must read the same, and cost nothing.
      const saved = yield* readRow(sql, messageId);
      if (saved !== null && saved.source === message.text && saved.error === null) {
        return saved.text ?? message.text;
      }
      const settings = yield* settingsService.value.getSettings;
      const result: MessageTranslation =
        (yield* readRow(sql, preparedId(message.text))) ??
        (yield* translateInput(settings.translation, message.text));
      if (result.error !== null) {
        yield* Effect.logWarning("Input translation failed; sending the original.", result.error);
      }
      yield* saveRow(sql, messageId, message.text, result);
      return result.text ?? message.text;
    }).pipe(
      Effect.catch((cause) =>
        Effect.logWarning("Input translation failed; sending the original.", cause).pipe(
          Effect.as(message.text),
        ),
      ),
    );
  });
});
