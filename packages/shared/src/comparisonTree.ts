import { toHast } from "mdast-util-to-hast";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkMath from "remark-math";
import { unified } from "unified";
import { sanitizeChatHast } from "./markdownHast.ts";

export type { ElementContent, Element, Root } from "hast";

const parser = unified().use(remarkParse).use(remarkGfm).use(remarkMath).freeze();

export function comparisonTree(markdown: string) {
  const tree = toHast(parser.parse(markdown));
  if (tree.type !== "root") throw new Error("Expected a Markdown document.");
  return sanitizeChatHast(tree);
}
