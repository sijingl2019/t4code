// T4 Code's own bot templates, kept apart from Orca's generated catalog (botTemplateCatalog.ts).
import type { BotTemplate } from "@t3tools/contracts/bots";

export const T4_BOT_TEMPLATES: ReadonlyArray<BotTemplate> = [
  {
    id: "tracker-auto-dev",
    category: "coding",
    name: "Tracker auto-dev",
    line: "Starts a thread for each tracker issue marked #!t4code and reports what it started.",
    firstChat:
      "Checks that a tracker is set up in Settings → Projects → Trackers with its tracker projects linked to T4 projects, lists the issues waiting (t4_tracker_issues), then offers to check every 15 minutes.",
    watches:
      "Issues assigned to you in the linked tracker projects whose description starts with #!t4code or @t4code",
    does: "Starts one thread per issue in the linked project. When the thread finishes, T4 posts its summary on the issue, commits it as `#<number> <title>` when that project ticks Commit, and moves the issue to the status picked there.",
    reports: "Here, when it starts issues or one fails to start",
    connectors: [],
    skills: ["tracker-auto-dev"],
    schedules: [
      {
        when: "Every 15 minutes",
        what: "Start new marked issues",
        prompt:
          "Dispatch tracker issues with the tracker-auto-dev skill and report only what started or failed.",
      },
    ],
    events: [],
    example: [
      "Started ONES-412 Fix login on Safari in qiko-manager.",
      "ONES-415 didn't start: no default model set for project hos-platform.",
    ],
  },
];

export const T4_BOT_TEMPLATE_SKILLS: Readonly<Record<string, string>> = {
  "tracker-auto-dev": `---
name: tracker-auto-dev
description: Start auto-development threads for tracker issues marked #!t4code, and report what started.
---

# Tracker auto development

The rules for which issues run live in T4 Code's settings (Settings → Projects → Trackers), not here:
tracker projects linked to T4 projects, the issue statuses shown, assigned to the owner, and a
description that starts with \`#!t4code\` or \`@t4code\` (a single word after it names the T4 project).

## Each run

1. Call \`t4_tracker_dispatch\`. It starts one thread per waiting issue and never starts a second
   thread for an issue.
2. Report in one line per issue: key, title, project, and the thread for each started one; the error
   for each that failed. Add any \`errors\` (a tracker or project that could not be read) in one line.
3. When nothing started or failed, reply with only NO_REPLY.

T4 Code itself handles the rest when a thread finishes: it posts the thread's final message on the
issue, commits and pushes as \`#<number> <title>\` when the tracker project ticks Commit, and moves the
issue to the status picked for that project. Don't do any of that yourself, and don't work on the
issues in this chat.

## When asked what is waiting

Call \`t4_tracker_issues\`; list each issue with its project and whether it has a thread.

## When it fails

- "No default model set for project X": the owner sets one in that project's settings.
- No issues and no errors although the owner expects some: check the marker is at the very start of
  the description, the issue is assigned to the owner, its status is shown by the tracker's Issue
  statuses, and its tracker project is linked to a T4 project.
`,
};
