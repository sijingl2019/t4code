import { describe, expect, it } from "@effect/vitest";

import {
  BOT_TEMPLATE_SKILLS,
  BOT_TEMPLATES,
  importKickoff,
  templateSetup,
  templateSoul,
  withoutSecretLines,
} from "./BotPackages.ts";

describe("bot packages", () => {
  it("leaves out lines that look like secrets", () => {
    const text = withoutSecretLines("name: Molty\napiKey: sk-abcdefghijkl\nvibe: calm\nBearer xyz");
    expect(text).toBe(
      "name: Molty\n[line left out: it looked like it holds a secret]\nvibe: calm\n[line left out: it looked like it holds a secret]",
    );
  });

  it("ships every template's skills", () => {
    expect(BOT_TEMPLATES.length).toBeGreaterThan(10);
    expect(BOT_TEMPLATES.some((entry) => entry.id === "tracker-auto-dev")).toBe(true);
    for (const template of BOT_TEMPLATES) {
      for (const skill of template.skills) expect(BOT_TEMPLATE_SKILLS[skill]).toContain("---");
    }
  });

  it("seeds a template bot's soul and setup notes", () => {
    const template = BOT_TEMPLATES.find((entry) => entry.id === "pr-review")!;
    const soul = templateSoul(template, "Reviewer");
    expect(soul.startsWith(`# Reviewer\n\n${template.line}\n\n## How I work`)).toBe(true);
    const setup = templateSetup(template);
    expect(setup).toContain(template.firstChat);
    expect(setup).toContain("T4 Code has no such events yet");
  });

  it("tells an importing bot to read through the filtered reader and ask first", () => {
    const kickoff = importKickoff({ app: "Hermes", name: "Hermes", folder: "/home/me/.hermes" });
    expect(kickoff).toContain("t4_bot_import_read");
    expect(kickoff).toContain("end your turn and write nothing until they answer");
    expect(kickoff).toContain("memory/imported-hermes.md");
  });
});
