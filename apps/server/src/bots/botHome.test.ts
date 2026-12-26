// oxlint-disable effecttsgo/node-builtin-import -- asserts on the files a bot home holds.
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { ProjectId } from "@t3tools/contracts/baseSchemas";
import { type Bot } from "@t3tools/contracts/bots";
import { afterEach, describe, expect, it } from "@effect/vitest";

import { botFolderSlug, reserveBotFolder, writeBotHome } from "./botHome.ts";

const bot = (name: string, id = "b1"): Bot => ({
  id,
  name,
  folder: "x",
  projectId: ProjectId.make(`bot:${id}`),
  avatar: "🤖",
  createdAt: "2026-12-01T00:00:00.000Z",
});

const dirs: string[] = [];
const tempDir = async () => {
  const dir = await NodeFSP.mkdtemp(NodePath.join(NodeOS.tmpdir(), "t4-bot-home-"));
  dirs.push(dir);
  return dir;
};
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => NodeFSP.rm(dir, { recursive: true, force: true })));
});

describe("bot home", () => {
  it("slugs names, falling back for names with no ASCII", () => {
    expect(botFolderSlug("PR Reviewer!")).toBe("pr-reviewer");
    expect(botFolderSlug("审查员")).toBe("bot");
  });

  it("reserves a fresh folder instead of reusing one on disk", async () => {
    const root = await tempDir();
    expect(await reserveBotFolder(root, "rex")).toBe("rex");
    expect(await reserveBotFolder(root, "rex")).toBe("rex-2");
  });

  it("seeds soul and memory once and keeps the owner's edits on rewrite", async () => {
    const home = await tempDir();
    await writeBotHome(home, bot("Rex"), "Terse and kind.");
    expect(await NodeFSP.readFile(NodePath.join(home, "SOUL.md"), "utf8")).toBe(
      "Terse and kind.\n",
    );
    await NodeFSP.writeFile(NodePath.join(home, "MEMORY.md"), "- 2026-12-01 prefers small PRs\n");
    await writeBotHome(home, bot("Rex II"));
    expect(await NodeFSP.readFile(NodePath.join(home, "MEMORY.md"), "utf8")).toBe(
      "- 2026-12-01 prefers small PRs\n",
    );
    expect(await NodeFSP.readFile(NodePath.join(home, "AGENTS.md"), "utf8")).toContain(
      "You are Rex II",
    );
    expect(await NodeFSP.readFile(NodePath.join(home, "CLAUDE.md"), "utf8")).toBe(
      "@AGENTS.md\n@SOUL.md\n@MEMORY.md\n",
    );
  });

  it("refuses a home that belongs to another bot", async () => {
    const home = await tempDir();
    await writeBotHome(home, bot("Rex", "b1"));
    await expect(writeBotHome(home, bot("Rex", "b2"))).rejects.toThrow("another bot");
  });
});
