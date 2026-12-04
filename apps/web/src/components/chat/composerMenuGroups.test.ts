import { describe, expect, it } from "vite-plus/test";

import type { ComposerCommandItem } from "./ComposerCommandMenu";
import { groupComposerMenuItems } from "./composerMenuGroups";

const item = (id: string, type: "path" | "thread") => ({ id, type }) as ComposerCommandItem;

describe("groupComposerMenuItems", () => {
  it("heads each run by kind and keeps the order", () => {
    const groups = groupComposerMenuItems([
      item("bot:env:a", "path"),
      item("thread:b", "thread"),
      item("project:env:c", "path"),
      item("path:file:d", "path"),
      item("path:file:e", "path"),
    ]);
    expect(groups.map((group) => [group.label, group.items.length])).toEqual([
      ["Bots", 1],
      ["Chats", 1],
      ["Projects", 1],
      ["Files", 2],
    ]);
  });
});
