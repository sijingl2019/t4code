import * as Atom from "effect/reactivity/Atom";
import {
  comparisonTree,
  type ElementContent,
  type Element,
  type Root,
} from "@t3tools/shared/comparisonTree";
import { readAloudSentenceEnds } from "@t3tools/shared/read-aloud";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { TranslateResult } from "@t3tools/contracts/translation";
import type * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { runAtomCommand, squashAtomCommandFailure } from "./state/runtime.ts";
import type { createServerEnvironmentAtoms } from "./state/server.ts";

export function prepareComparison(markdown: string) {
  const tree = comparisonTree(markdown);
  const rows: { text: string; translate: boolean; group: number }[] = [];
  let group = 0;
  function visit(parent: Root | Element, literal = false) {
    const children: ElementContent[] = [];
    for (const child of parent.children) {
      if (child.type === "element") {
        const block = /^(p|h[1-6]|li|th|td|br|pre|blockquote)$/.test(child.tagName);
        if (block) group++;
        visit(child, literal || child.tagName === "code");
        if (block) group++;
        children.push(child);
      } else if (child.type === "text" && child.value.trim()) {
        const value = child.value;
        let start = 0;
        for (const end of literal ? [value.length] : readAloudSentenceEnds(value)) {
          const text = value.slice(start, end);
          start = end;
          if (!text.trim()) {
            children.push({ type: "text", value: text });
            continue;
          }
          const index = rows.length;
          rows.push({ text, translate: !literal && /\p{L}/u.test(text), group });
          children.push({
            type: "element",
            tagName: "span",
            properties: { dataPair: group, dataRun: index },
            children: [{ type: "text", value: text }],
          });
          if (end < value.length || /[.!?。！？]\s*$/u.test(text)) group++;
        }
      } else if (child.type !== "doctype") children.push(child);
    }
    parent.children = children;
  }
  visit(tree);
  return { tree, rows };
}

export type Comparison = ReturnType<typeof prepareComparison>;
export type ComparedService = { serviceId: string; name: string; lines: string[]; error?: string };

export function translatedTree(source: Comparison, lines: string[]) {
  function copy(node: Element): Element {
    const index = node.properties.dataRun;
    return {
      ...node,
      children:
        typeof index === "number"
          ? [{ type: "text", value: lines[index]! }]
          : node.children.map((child) => (child.type === "element" ? copy(child) : child)),
    };
  }
  return {
    ...source.tree,
    children: source.tree.children.map((child) => (child.type === "element" ? copy(child) : child)),
  };
}

export async function translateComparison(
  registry: AtomRegistry.AtomRegistry,
  command: ReturnType<typeof createServerEnvironmentAtoms>["translateText"],
  environmentId: EnvironmentId,
  source: Comparison,
  signal: AbortSignal,
) {
  const batches: { index: number; text: string }[][] = [];
  let length = 0;
  for (const [index, row] of source.rows.entries()) {
    if (!row.translate) continue;
    const prose = row.text.trim();
    for (let offset = 0; offset < prose.length;) {
      let end = Math.min(offset + 19000, prose.length);
      if (end < prose.length && /[\uD800-\uDBFF]/.test(prose[end - 1]!)) end--;
      const text = prose.slice(offset, end);
      offset = end;
      if (!batches.length || length + text.length + 2 > 20000) {
        batches.push([]);
        length = 0;
      }
      batches.at(-1)!.push({ index, text });
      length += text.length + 2;
    }
  }
  const services = new Map<string, ComparedService>();
  let target: TranslateResult["targetLanguage"] | undefined;
  for (const batch of batches) {
    if (signal.aborted) return { services: [], target };
    const result = await runAtomCommand(
      registry,
      command,
      {
        environmentId,
        input: { text: batch.map((part) => part.text).join("\n\n"), segmented: true },
      },
      { signal, reportFailure: false },
    );
    if (result._tag !== "Success") throw squashAtomCommandFailure(result);
    target = result.value.targetLanguage;
    for (const item of result.value.results) {
      const service: ComparedService = services.get(item.serviceId) ?? {
        serviceId: item.serviceId,
        name: item.name,
        lines: source.rows.map((row) => (row.translate ? "" : row.text)),
      };
      services.set(item.serviceId, service);
      const parts = item.text?.trim().split(/\r?\n\s*\r?\n/);
      if (!parts || parts.length !== batch.length) {
        service.error = item.error ?? "Translation did not preserve sentence boundaries.";
        continue;
      }
      for (const [i, part] of batch.entries()) service.lines[part.index] += parts[i]!.trim();
    }
  }
  for (const service of services.values()) {
    service.lines = service.lines.map((line, i) =>
      source.rows[i]!.translate
        ? source.rows[i]!.text.replace(source.rows[i]!.text.trim(), () => line)
        : line,
    );
  }
  if (!batches.length)
    services.set("source", {
      serviceId: "source",
      name: "",
      lines: source.rows.map((row) => row.text),
    });
  return { services: [...services.values()], target };
}

export type MessageComparison = {
  source: Comparison;
  controller: AbortController;
  result?: Awaited<ReturnType<typeof translateComparison>>;
  error?: string;
};

// The footer and message body can be separate virtual rows.
export const comparisonAtom = Atom.family((_key: string) =>
  Atom.make<MessageComparison | null>(null).pipe(Atom.setIdleTTL(5 * 60_000)),
);

export function toggleComparison(
  registry: AtomRegistry.AtomRegistry,
  command: ReturnType<typeof createServerEnvironmentAtoms>["translateText"],
  environmentId: EnvironmentId,
  key: string,
  text: string,
) {
  const atom = comparisonAtom(key);
  const current = registry.get(atom);
  if (current) {
    current.controller.abort();
    registry.set(atom, null);
    return;
  }
  const controller = new AbortController();
  const source = prepareComparison(text);
  registry.set(atom, { source, controller });
  void translateComparison(registry, command, environmentId, source, controller.signal).then(
    (result) => {
      if (!controller.signal.aborted) registry.set(atom, { source, controller, result });
    },
    (cause: unknown) => {
      if (controller.signal.aborted) return;
      const error =
        cause && typeof cause === "object" && "detail" in cause
          ? String(cause.detail)
          : cause instanceof Error
            ? cause.message
            : String(cause);
      registry.set(atom, { source, controller, error });
    },
  );
}

export function comparisonRows(comparison: MessageComparison) {
  const service = comparison.result?.services.find((item) => !item.error);
  const rows: { group: number; left: string; right: string }[] = [];
  for (const [index, run] of comparison.source.rows.entries()) {
    const last = rows.at(-1);
    const right = service?.lines[index] ?? "";
    if (last?.group === run.group) {
      last.left += run.text;
      last.right += right;
    } else rows.push({ group: run.group, left: run.text, right });
  }
  return rows;
}
