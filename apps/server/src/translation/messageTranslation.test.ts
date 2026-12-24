import { afterEach, assert, describe, it, vi } from "@effect/vitest";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import { TranslationService } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";

import * as ServerSettingsModule from "../serverSettings.ts";
import {
  inputLanguage,
  makeInputTranslator,
  protectVerbatim,
  readMessageTranslation,
  restoreVerbatim,
} from "./messageTranslation.ts";

const service = Schema.decodeSync(TranslationService)({
  id: "g",
  kind: "google",
  name: "Google",
  apiKey: "key",
});
const layer = Layer.merge(
  ServerSettingsModule.layerTest({ translation: { services: [service] } }),
  NodeSqliteClient.layer({ filename: ":memory:" }),
);

/** Google, answering with `translate` of what it was asked. */
const stubGoogle = (translate: (text: string) => string) => {
  const fetchMock = vi.fn(async (_url: string, init: { body: string }) =>
    Response.json({
      data: { translations: [{ translatedText: translate(JSON.parse(init.body).q) }] },
    }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};
afterEach(() => vi.unstubAllGlobals());

const translate = (text: string, flag = true) =>
  Effect.gen(function* () {
    const translator = yield* makeInputTranslator;
    const sql = yield* SqlClient.SqlClient;
    const message = { id: "m1", text, context: { translate: flag } };
    const sent = yield* translator(message);
    const again = yield* translator(message);
    return { sent, again, saved: yield* readMessageTranslation(sql, "m1") };
  }).pipe(Effect.provide(layer));

describe("input translation", () => {
  it("keeps code, links, mentions and chips out of the translator's reach", () => {
    const chip = "[日志](t3-context://v1/thread/thread_a)";
    const source = `看 @src/主.ts 里的 \`变量\`，参考 https://a.b/c 和 ${chip}\n\`\`\`ts\n// 注释\n\`\`\`\n然后 [[7]] 修复`;
    const { text, parts } = protectVerbatim(source);
    assert.deepEqual(parts, [
      "@src/主.ts",
      "`变量`",
      "https://a.b/c",
      chip,
      "```ts\n// 注释\n```",
      "[[7]]",
    ]);
    assert.strictEqual(restoreVerbatim(text, parts), source);
    assert.strictEqual(restoreVerbatim("See[[0]]and", ["`a`"]), "See `a` and");
    assert.isNull(restoreVerbatim("lost", ["`a`"]));
  });

  it("translates mostly-English text that has another language in it", () => {
    assert.strictEqual(inputLanguage("把 ProviderTurnStartService 改成 async"), "zh-Hans");
    assert.isNull(inputLanguage("Où est la bibliothèque"));
    assert.isUndefined(inputLanguage("Fix the build"));
  });

  it.effect("hands over the translation, saves it, and reuses it for a resend", () =>
    Effect.gen(function* () {
      const fetchMock = stubGoogle((text) => text.replace("修复", "Fix"));
      const { sent, again, saved } = yield* translate("修复 `foo`");
      assert.strictEqual(sent, "Fix `foo`");
      assert.strictEqual(again, sent);
      assert.deepEqual(saved, { text: "Fix `foo`", service: "Google", error: null });
      assert.strictEqual(fetchMock.mock.calls.length, 1);
    }),
  );

  it.effect("sends the original when the translation loses something", () =>
    Effect.gen(function* () {
      stubGoogle(() => "Fix");
      const { sent, saved } = yield* translate("修复 `foo`");
      assert.strictEqual(sent, "修复 `foo`");
      assert.include(saved?.error ?? "", "Google: The translation dropped");
    }),
  );

  it.effect("leaves English, slash commands and unmarked messages alone", () =>
    Effect.gen(function* () {
      const fetchMock = stubGoogle(() => "no");
      assert.strictEqual((yield* translate("Fix it")).sent, "Fix it");
      assert.strictEqual((yield* translate("/review 修复")).sent, "/review 修复");
      assert.strictEqual((yield* translate("修复", false)).sent, "修复");
      assert.strictEqual(fetchMock.mock.calls.length, 0);
    }),
  );
});
