/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import type { ComposerCommandItem } from "./ComposerCommandMenu";

function groupLabel(item: ComposerCommandItem): string | null {
  switch (item.type) {
    case "thread":
      return "Chats";
    case "environment":
      return "Machines";
    case "model":
      return "Models";
    case "path":
      if (item.id.startsWith("bot:")) return "Bots";
      return item.id.startsWith("project:") ? "Projects" : "Files";
    default:
      return null;
  }
}

/** Cuts the `@` list into headed runs, keeping its order so keyboard movement is unchanged. */
export function groupComposerMenuItems(items: ReadonlyArray<ComposerCommandItem>) {
  const groups: Array<{ label: string | null; items: ComposerCommandItem[] }> = [];
  for (const item of items) {
    const label = groupLabel(item);
    const last = groups.at(-1);
    if (last && last.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return groups;
}
