@AGENTS.md

# t4code

t4code is a personal fork of [t3code](https://github.com/pingdotgg/t3code) (MIT). It keeps the t3code
architecture (Node server + web/desktop/mobile/marketing clients) and adds features on top. Only the
desktop app is built and used for now.

## 上游同步（Upstream sync）

Git remotes:

- `upstream` → `https://github.com/pingdotgg/t3code.git` (t3code, read-only for us)
- `origin` → `https://github.com/sijingl2019/t4code.git` (this repo)

History: `master` sits directly on top of t3code's `main` history (the first t4code commit's parent is
a real t3code commit), so upstream updates arrive by an ordinary `git merge`, never by copying files.

To pull a new t3code release and keep our changes:

```bash
bash scripts/sync-upstream.sh
# or, from a local clone that is already up to date:
UPSTREAM_SOURCE=/e/workspace/t3code bash scripts/sync-upstream.sh
```

The script refuses a dirty tree, fetches `upstream/main`, merges it, runs `pnpm install` and
`pnpm run check`, and pushes to `origin`. On conflicts it stops; resolve, commit, push.

Rules that keep merges cheap (follow them for every t4code change):

1. **Prefer new files** for t4code features (e.g. `apps/server/src/issues/`,
   `packages/contracts/src/issues.ts`). Upstream never touches them, so they never conflict.
2. **Edits to upstream files stay small and additive**: add a field, a list entry, or a handler line
   next to the existing ones. Do not reformat, rename, or move upstream code.
3. **`@t3tools/contracts` has no root export**: import `@t3tools/contracts/<module>`, and list each new t4code
   contracts module (`bots`, `issues`, `memory`, `translation`) in `packages/contracts/package.json` `exports`.
4. **Do not rename `@t3tools/*` packages** or other upstream identifiers; only app identity strings
   were changed (see below).
5. When resolving a conflict, take upstream's version and re-apply the t4code addition on top.
   After the merge, check the "Upstream files t4code touches" list below still holds.

Install note: npmmirror lags npm for some pre-release versions t3code pins, which fails pnpm's
`minimumReleaseAge` check ("version not present in registry manifest"). Route just those scopes to
npm in `~/.npmrc`, e.g. `@distilled.cloud:registry=https://registry.npmjs.org/` (also `@generaltranslation`); `@effect` needs it too (without
it the Windows type checker `@effect/tsgo-win32-x64` is silently skipped and `check` fails).
Node: use the version in `package.json` `engines` (nvm-windows).

`pnpm run check` is the one static check (format, lint, types). t4code test files that use `vi.mock` /
`Layer.mock` are listed in `oxlint-plugin-t3code/legacy-mock-soup-allowlist.json`; keep those entries on merge.

## Upstream files t4code touches

Isolation from an installed t3code (data dir `~/.t4`, scheme `t4code://`, app id `com.t4code.app`,
product name "T4 Code"):
`apps/desktop/package.json`, `apps/desktop/scripts/electron-launcher.mjs`,
`apps/desktop/src/app/{DesktopEnvironment,DesktopStatePaths,DesktopUserData}.ts`,
`apps/desktop/src/electron/ElectronProtocol.ts`, `apps/server/src/{os-jank,httpCors}.ts`,
`packages/shared/src/{codexAuthHandoff,providerAuthReturnUrl,promptLinks,remote}.ts`, `scripts/build-desktop-artifact.ts`
(also: staged package name `t4code` so the default install dir is `%LOCALAPPDATA%\Programs\t4code`, not T3's;
mac/linux protocol schemes `t4code`; NSIS assisted installer with a choosable install directory;
`WINDOWS_PACKAGED_PAYLOAD_FILE_LIMIT` raised from 80 to 400, the current payload is 330 files (most are server-compile-cache entries, which grow with the server code); `apps/desktop/resources/installer.nsh` `customHeader` undefines
`allowToChangeInstallationDirectory` after the directory page so reinstalling into the same folder
keeps shortcuts and the taskbar pin).

Branding (T4 Code name, `~/.t4` home including dev default and remote SSH/WSL runtimes): applied by
`scripts/t4-rebrand.sh`, a sed pass over upstream text that `sync-upstream.sh` re-runs after every
merge. On a text conflict take upstream's side and re-run the script; never hand-edit "T3 Code" lines.
The sidebar brand mark draws "T3" as an SVG (`T3Wordmark`), which the script cannot rewrite, so
`apps/web/src/components/sidebar/SidebarChrome.tsx` renders the text "T4" in its place; re-apply after a
conflict there. `T3Wordmark.tsx` (web and mobile) draws a "4" in place of the "3" glyph (tool-activity
row logo); on conflict take upstream's and swap the second subpath back. The script also rewrites "T3 thread"
in client tool-activity copy (server/model-facing text stays). The MCP server now advertises "T4 Code", so `packages/shared/src/t3McpToolPresentation.ts` matches
`t[34]` in its display-name prefix regex.
`README.md` starts with a T4 section (screenshot in `docs/t4/`) above upstream's text; on conflict keep
that section and take upstream's below it.
Code identifiers (`@t3tools/*`, `T3CODE_*`, `t3.json`, the worktree-local `.t3` dev dir), docs and
the marketing site stay upstream's. Icons (`assets/{prod,dev}`, `apps/web/public`) were retouched
from T3 to T4 by hand; on an icon conflict keep ours (`git checkout --ours`).

Features:

- Window background image + opacity + blur: client settings `windowBackgroundImage` /
  `windowBackgroundOpacity` / `windowBackgroundBlur` (frosted glass, `filter: blur` on the image) /
  `windowBackgroundFit` (fill/fit/stretch/tile/center) (`packages/contracts/src/settings.ts`), overlay in
  `apps/web/src/appInit.tsx`, UI in `AppearanceSettingsPanel.tsx`, reset/search entries in
  `SettingsPanels.tsx` / `settingsSearch.ts`. The image is a data URL of several MB, so the string
  regexes in `packages/shared/src/schemaJson.ts` (`fromLenientJson`) match in runs; upstream's
  per-character `(?:[^"\\]|\\.)*` overflows the stack and the desktop app exits at startup.
- Sidebar grouped by project with an always-visible new-thread button on the project row:
  `boringSidebarEnabled` defaults to `true` (`settings.ts`), `SidebarProjectFolderHeader.tsx`;
  projects with no threads still get a folder (`keepEmptyFolders` in `Sidebar.tsx`, upstream keeps only pinned ones); a collapsed folder hides all
  its threads, the open one too (upstream keeps the open thread visible; `projectFolders` in `Sidebar.tsx`).
- Issue trackers (server settings `issueTrackers`, `issueProjectBindings`; the old `issueAutoDev` poller
  setting was removed and is dropped on decode): service in
  `apps/server/src/issues/`. `issueTrackers` is a list of connections, each with a kind (`ones` or
  `jira`; Jira is selectable and saved but has no adapter yet). `null` means unmigrated:
  `issueTrackersOf` (contracts) then returns the legacy single `ones` setting as tracker id `ones`,
  which keeps the `ones-password` secret slot (`settingsSecrets.ts`); bindings carry a `trackerId`
  defaulting to `ones`, and auto-dev keys (`ones-auto:` / `ones-auto-message:`) stay the bare issue
  uuid for that tracker and become `<trackerId>/<uuid>` for others. Trackers are adapters: `IssueTrackerClient.ts`
  is the base class (login session, 401 re-login, timed JSON requests, attachment downloads), each
  tracker subclasses it (`OnesClient.ts`) and registers in `issueTrackers.ts`; `IssueService` only sees
  the base class. A binding (`issueProjectBindings`) ties a tracker project id to a T4 project's
  workspace root; one tracker project may have several. Each tracker's `statusFilter` (default / include /
  exclude by status id) narrows which assigned issues are listed; `issues.catalog` returns the
  tracker's projects and statuses for the settings UI. Auto development picks up issues whose
  description starts with `#!t4code` (`ISSUE_AUTO_DEV_MARKER`). A single token on that line names
  the target T4 project (e.g. `#!t4code qiko-manager`), which matters when one tracker project is
  bound to several. Nothing polls on the server: the "Tracker auto-dev" bot template
  (`apps/server/src/bots/t4BotTemplates.ts`, merged ahead of Orca's catalog in `BotPackages.ts`) runs on a
  scheduled task and calls bot MCP tools `t4_tracker_issues` / `t4_tracker_dispatch` (`mcp/toolkits/bots/`,
  `IssueService.pending` / `dispatch`). The Commit button's
  message for a thread started from an issue becomes `#123 <title>` + description body (a typed
  message gets `#123` prepended): `packages/shared/src/issueCommitMessage.ts`, applied server-side by
  `apps/server/src/issues/issueCommitMessage.ts`, hooked into
  `runStackedAction` in upstream `apps/server/src/git/GitManager.ts` (two lines marked `t4code`).
  The Commit dialog also starts filled with that message for any issue thread (`issueCommitDraft`,
  passed `ChatView.tsx` → `ThreadDetailsPanel.tsx` → `GitActionsControl.tsx` `defaultCommitMessage`,
  lines marked `t4code`).
  Each `completed` run of an auto-dev thread (first message id `ones-auto-message:<uuid>`) posts its
  last assistant message verbatim as an issue comment (`commentRunSummary` in `IssueService.ts`), then,
  if the issue's tracker project ticks Commit (`autoCommitProjectIds`), commits and pushes the thread's checkout through `GitManager.runStackedAction` (`commit_push`) with
  `#<number> <title>` + that same summary (`autoDevCommitMessage`; the agent itself is told not to commit), then,
  if the issue's tracker project has a status in `projectDoneStatusIds`, moves the issue there via the matching workflow transition. RPCs `issues.*` in
  `packages/contracts/src/{issues,rpc}.ts`, scopes in `apps/server/src/auth/RpcAuthorization.ts`,
  handlers in `apps/server/src/ws.ts`, layer in
  `apps/server/src/orchestration-v2/runtimeLayer.ts`, secrets in `apps/server/src/settingsSecrets.ts` (their paths listed in `serverSettings.test.ts` "strictly decoded" case), span aggregates in `apps/server/src/observability/RpcInstrumentation.ts`, mock layer in `apps/server/src/ws.test.ts`.
  Client: commands in `packages/client-runtime/src/state/server.ts`, guarded scopes in
  `packages/contracts/src/clientRpcPermissions.ts`, "Trackers" settings section `IssueSettings.tsx` (mounted in
  `ProjectsSettings.tsx`, shown when no project is selected; one card per tracker with its tracker projects
  and a T4 project multi-picker), "Link" dialog opened from the project folder's "…" menu
  (`IssueProjectLinkDialog` in `apps/web/src/issues/OnesProjectLinks.tsx`; an unbound project's folder
  row also shows a link button after its thread count, `SidebarProjectFolderHeader.tsx`), issue picker `components/sidebar/OnesIssuePickerDialog.tsx` (opened from
  `SidebarProjectFolderHeader.tsx`; picking an issue calls `issues.execute`, so it gets the same `[KEY] title` thread
  dispatch would start and dispatch skips it), and "Pull Issues Now" in the folder's "…" menu (`issues.pull` →
  `pollProject`: the auto-dev dispatch for that one project). Every launch
  first looks up an existing thread for the issue (`issueThreads`), so an issue never gets a second thread.
- Sidebar project folder "…" menu (Pin / Edit / Link Issues / Open in File Explorer / Open in <the thread panel's preferred editor> / Archive / Remove) in place of
  the collapse chevron, with an Edit project dialog (name, icon, ONES projects, link to full settings):
  `components/sidebar/ProjectFolderMenu.tsx`, mounted in `SidebarProjectFolderHeader.tsx`
  (`onOpenSettings` passed from `Sidebar.tsx`).
- Settled shelf project filter: clicking the Settled count opens a project picker; the icons before the count are the picked project's, or the first two projects stacked with a "+" when more (`sidebar/SettledProjectFilter.tsx`, default all,
  not persisted; `settledFilterKey` in `Sidebar.tsx`, `filter` prop in `sidebar/SidebarListMarkers.tsx`, marked
  `t4code`). It narrows the loaded rows, the count and the older-settled page scopes. The Projects header's picker shares that key, so
  picking in either one narrows both (a bot or archived project, pickable only in Settled, leaves Projects whole);
  the Bots header keeps its own. The shelf is otherwise upstream's
  flat list.
- Project order ignores older settled threads (`apps/web/src/state/projectActivityThreads.ts`, used by the
  `projectSortRanksAtomFamily` in `hooks/useSidebarProjectGroups.ts`, marked `t4code`): opening the Settled shelf loads
  them, which upstream lets reorder the projects.
- A closed sidebar section (Bots, Projects, Archived) still shows the open thread under its project, even when
  that folder is collapsed (`openThreadFolders` in `Sidebar.tsx`); clicking that folder opens the section.
- Tray icon (Windows/Linux): upstream's (`apps/desktop/src/window/DesktopTray.ts`, client setting
  `keepRunningInTray`, toggled in Labs settings). t4code adds a "Settings" menu entry there and turns the setting
  on by default, also with no stored client settings (`settings.ts`, lines marked `t4code`).
- Global memory (off by default): server setting `globalMemory`; `apps/server/src/memory/` listens to
  `run.updated`, summarizes a thread every N turns or M minutes (first wins) through
  `generateTranscriptionPostProcessing`, and stores memories in self-created `t4_memory_*` tables in
  `statev2.sqlite` (deliberately outside `persistence/Migrations`, so upstream migration numbers never
  collide). MCP tools `t4_memory_search` / `t4_memory_recent` in `apps/server/src/mcp/toolkits/memory/`.
  Upstream files touched: `packages/contracts/src/{settings,rpc,clientRpcPermissions}.ts`, `packages/contracts/package.json`,
  `apps/server/src/{ws,ws.test}.ts`, `auth/RpcAuthorization.ts`, `observability/RpcInstrumentation.ts`,
  `orchestration-v2/runtimeLayer.ts`, `mcp/McpHttpServer.ts`, `mcp/toolkits/toolSearch/tools.ts`
  (one phrase), `provider/AgentContextBudget.test.ts`, `provider/agentContextBudget.json` (on conflict
  take upstream, rerun the test and set the measured value), `packages/client-runtime/src/state/server.ts`,
  `apps/web/src/components/settings/{ProviderSettingsPanel,settingsSearch}.ts(x)`,
  `packages/shared/src/serverSettings.ts` (replaces `globalMemory.modelSelection` whole); UI in
  `GlobalMemorySettings.tsx`.
- Citation comment popover: clicking away or moving focus out acts like Cancel (draft discarded, a
  just-cited chip removed); upstream saves the draft. `assistantCitationCommentDismissal.ts` (one
  line) and the `onOpenChange` block in `AssistantCitationChip.tsx`, both marked `t4code`.
- Archived shelf: archived projects' folders (empty ones too) sit under a collapsible "Archived" header
  directly above the Settled shelf at the bottom (`components/sidebar/SidebarArchivedShelf.tsx`; `keepEmptyFolders`, the folder
  `collapsed` line and the header push in `Sidebar.tsx`, marked `t4code`). Upstream shows an archived
  project only while it has active threads.
- Running-only thread filter: a header toggle next to the project filter in `Sidebar.tsx` (`runningOnly`,
  marked `t4code`) keeps only threads with an active runtime or waiting on approval/input/a sub-thread/background
  work, and hides empty folders. It opens the Bots, Projects and Archived sections while on (`useFilteredExpanded`);
  turning it off restores their stored state.
- Working shelf also folds threads waiting on approval, input, or a sub-thread (`isThreadWaiting` /
  `isThreadInWorkingShelf` in `client-runtime/src/state/threadInbox.ts`, used by web `Sidebar.tsx` and mobile
  `threadListV2.ts`); upstream returns them to the inbox. The list itself is now split by `partitionThreadList`
  (`client-runtime/src/state/threadList.ts`, web and mobile), which carries the `t4code` line.
- Issue board (footer "Issue board" button in `SidebarChrome.tsx`, shown once `issueProjectBindings` is non-empty):
  a `/issue-board` page like `/pull-requests` (route `routes/_chat.issue-board.tsx`; upstream owns `/issues`, listed in
  `isSidebarUtilityPage` in `sidebar/mainAppLocation.ts`, marked `t4code`).
  `apps/web/src/issues/IssueBoardPage.tsx` lists the user's open issues in every tracker project, plus finished ones that have a thread (unlinked ones cannot be run)
  (`issues.board`), changes their status (`issues.setStatus`, via `moveToStatus`), and runs one
  (`issues.execute` → `launchAuto`, same `ones-auto:` command id, so one thread per issue). A row's dot
  reads the issue's thread (found by its `ones-auto-message:` first message id) from the client's
  thread shells: red failed, yellow working (pulsing), green completed.
- "Open Issue" row under "Open in" in the thread details panel for auto-dev threads: the link is read
  from the opening prompt's `链接:` line (`apps/web/src/issues/AutoDevIssueButton.tsx`), passed as
  `issueUrl` from `ChatView.tsx` into `chat/ThreadDetailsPanel.tsx` (lines marked `t4code`).
- Agent servers on Windows: the Servers list also shows servers an agent started (upstream's Windows scan attributes
  terminal owners only and uses agent owners just to keep sessions alive): the `win32` branch of `scanUnlocked` in
  `apps/server/src/preview/PortScanner.ts`, lines marked `t4code`.
- Action terminals: every Action (project script or launch.json config) opens in its own terminal tab, never a
  split (upstream pairs two Actions side by side), and a rerun restarts that same terminal. Ownership is kept in
  `localStorage` (`lib/actionTerminal.ts`) and dropped on close (`useThreadTerminalActions.ts`); lines marked
  `t4code`, also in `useChatTerminalActions.ts`.
- VS Code launch configs in Actions: the thread details Actions menu lists `.vscode/launch.json` `node` /
  `node-terminal` `launch` configs under "From launch.json" (`apps/web/src/vscode/`), run in a new terminal
  with their `cwd`/`env` (platform overrides applied, `${workspaceFolder}` resolved). `debugpy`/`python` configs
  run as `<interpreter> program|-m module args` (no debugger): interpreter from the config's `python`, else
  `.vscode/settings.json` `python.defaultInterpreterPath`, else a "Select Interpreter" picker
  (`VscodeInterpreterPicker.tsx`, hosted in `ChatView.tsx`) that saves the choice to that setting. Lines marked `t4code`
  in `ProjectScriptsControl.tsx`, `chat/ThreadDetailsPanel.tsx`, `ChatView.tsx`, `files/projectFilesQueryState.ts`
  (`allowMissing`); the server expands `${env:NAME}` in terminal env values (`expandEnvReferences` in
  `apps/server/src/terminal/Manager.ts`).
- Selection translation: a "Translate" button beside "Cite" on selected assistant text
  (`AssistantSelectionToolbar.tsx`, lines marked `t4code`) opens `chat/TranslationPopover.tsx`, which calls
  `translation.translate` on the thread's environment. Server setting `translation` (target/fallback language,
  identifier/line-break preprocessing, ordered `services` of kind `google` (Cloud Translation v2) or `openai`
  (chat completions, non-streaming, editable prompts)); every enabled service answers. Contracts in
  `packages/contracts/src/translation.ts`, logic in `apps/server/src/translation/translate.ts`, API keys as
  secrets `translation-<id>-apiKey` (`settingsSecrets.ts`), UI `settings/TranslationSettings.tsx` mounted after
  Global memory in `ProviderSettingsPanel.tsx`. Wiring follows the `memory.*` RPC lines in the same files.
- Input translation: with `translation.autoTranslateInput` (or the composer's own switch, kept per chat in
  `localStorage`, `apps/web/src/lib/autoTranslate.ts`) a sent message carries `context.translate` (`composerContext.ts`).
  The stored message keeps the user's words; `makeMessageProjector` (`bots/botMentions.ts`) hands the agent the English
  from `apps/server/src/translation/messageTranslation.ts` at turn start / steer: code, links, mentions and chips go
  through as `[[n]]` placeholders (when a service loses one, the prose between them is translated piece by piece), and the
  first enabled service that works wins. The composer translates before it sends (`usePrepareTranslation` →
  `translation.prepareMessage`, reused at turn start by its text), so a failure shows an error and keeps the draft; a failure
  that only happens at turn start still sends the original. Results
  live in the self-created `t4_message_translations` table, read by `translation.message` for the button beside the
  message's copy button. Slash commands, English text and answers to agent questions are sent as written. UI in
  `chat/InputTranslation.tsx`; lines marked `t4code` in `ChatComposer.tsx`, `TimelineUserMessageRow.tsx`,
  `useComposerSend.ts`, `useQueuedRunEdit.ts`.
- Terminal sidebar (`ThreadTerminalDrawer.tsx`): wider (`w-48`, upstream `w-36`) and each group's terminals hang
  off the group header with tree elbow lines (`TerminalSidebarGroup`, marked `t4code`). Split panes are
  flex children with draggable dividers, each kept at least 160px (`TerminalSplitPanes`, marked `t4code`;
  upstream uses an equal-width grid).
- One terminal drawer per project (a bot's home is a project), shared by all its chats and open until closed by hand:
  its sessions, UI state and focus are kept under a stand-in thread id `project-terminal.<projectId>`
  (`projectTerminalThreadId` in contracts `terminal.ts`; `apps/web/src/lib/projectTerminal.ts`), so thread deletion and
  settling never touch them and `ProjectService.delete` closes them. New terminals start in the open chat's checkout;
  an Action owns one terminal per worktree (`checkoutActionId`). Right-panel terminals and worktree setup terminals stay
  the thread's own (setup opens in the right panel). `ChatView.tsx` `drawerRef` is the drawer, `activeThreadRef` the chat;
  any `selectThreadTerminalUiState` by thread must go through `readDrawerTerminalRef`. The toolbar's trash closes every
  terminal and the panel; a row's × closes that one.
- Terminal restart: a Restart button in the terminal toolbars and on each sidebar row (`ThreadTerminalDrawer.tsx`,
  marked `t4code`) reopens the terminal with `terminal.open` `restart: true` (contracts `terminal.ts`; server
  `terminal/Manager.ts` treats it as a launch-context change and emits `restarted`), then retypes the script the
  terminal was started for, remembered client-side by `runProjectScript` (`components/terminal/terminalRelaunch.ts`).
  Shared as `useRestartTerminal`; also on each Servers row started from a thread terminal (`ThreadServersPanel.tsx`).
  An Action (project script or launch.json config) whose own terminal (`lib/actionTerminal.ts`) still runs a process
  shows a restart mark in the Actions menu (`ActionRestartMark.tsx`; `isActionRunning` passed `ChatView.tsx` →
  `ThreadDetailsPanel.tsx` → `ProjectScriptsControl.tsx` / `VscodeLaunchMenuItems.tsx`); clicking it reruns the
  Action in that terminal with `restart: true`.
- File tabs beside the thread title: clicking a file in the Files panel no longer turns that panel into a
  file view (so Files stays one panel); it opens the file as a tab after the thread title, with a chat
  button that returns to the conversation (`threadFileTabsStore.ts`, session-only;
  `components/files/ThreadFileTabs.tsx`). The tab's view covers the conversation area, which stays mounted.
  Lines marked `t4code` in `ChatView.tsx` (Files `onOpenFile`, header `trailing`, overlay), `chat/ChatHeader.tsx`
  (`trailing` prop) and `files/FilePreviewPanel.tsx` (`hideExplorer`); the tab view reads its mutation id through `ThreadFileTabViewHost` (`chat/ThreadWorkspaceReaders.tsx`, like upstream's dialog host). Chat file links still open in the right panel.
- Open files with (默认打开方式): client setting `fileOpenTarget` (`"app"` or an `EditorId`, default `app`) picks where a
  plain click on a chat file link, a sent @-mention chip or a diff file opens it; Ctrl/⌘-click on a chat link or chip
  does the other one. `apps/web/src/defaultFileEditor.ts` resolves it (null = built-in viewer: editor missing, remote
  environment, or no permission; media, PDF and Office files always stay built-in). UI in
  `settings/FileOpenTargetSettings.tsx` (Chat settings, "Files"). Lines marked `t4code` in `ChatMarkdown.tsx`,
  `chat/MarkdownFileLink.tsx`, `chat/UserMessageContextChips.tsx`, `DiffPanel.tsx`, `editorPreferences.ts`;
  reset/search entries in `SettingsPanels.tsx` / `settingsSearch.ts`. The Files panel still opens tabs in the app.
  With an editor as the default, the diff / Files right-click menu (`fileContextMenu.ts`) uses it for "Open" and lists the
  other editors plus the built-in viewer under "Open with"; a chat link's menu adds "Open in built-in viewer".
- Bots (ported from Orca `e:/workspace/orca`, `src/main/bots/`): server setting `bots` (written only by
  `apps/server/src/bots/BotService.ts`, RPCs `bots.*`). Each bot owns a home folder `<baseDir>/bots/<folder>`
  (`botHome.ts`: seeded SOUL.md / MEMORY.md the owner and the bot edit; generated AGENTS.md with Orca's
  tools and rules mapped to T4 MCP tools, CLAUDE.md importing all three, bot.json) registered as a T4 project
  with the bot's emoji as its icon, so its chats are that project's threads and cross-project work goes through
  `t3_thread_launch`. Create launches a first chat with Orca's first-run kickoff. Sidebar: bot folders lead the
  folder list under a "Bots" header with a New bot button (`sidebar/SidebarBotsShelf.tsx`, lines marked
  `t4code` in `Sidebar.tsx`). `bots/BotDialog.tsx` only creates a blank bot; everything else is on the bot's page
  `/bots/$botId` (`bots/BotPage.tsx`, route `_chat.bots.$botId.tsx`; tabs Overview / Identity / Memory /
  Automations / Tools / Channels), opened by the gear on a bot's folder (`BotPageButton`, in place of the tracker
  link button in `SidebarProjectFolderHeader.tsx`) or its "…" → Edit (`ProjectFolderMenu.tsx`).
  Wiring follows the `memory.*` RPC lines. Delete removes the project and threads but keeps the home folder.
  Items (Orca's bot items): `bots/BotItemService.ts`, self-created `t4_bot_items` / `t4_bot_item_events`
  tables in `statev2.sqlite`; statuses planned/working/waiting/needs_you/done/canceled, asks with option
  buttons. Bots use MCP tools `t4_bot_item_add/list/show/set/link` (`mcp/toolkits/bots/`, thread-only;
  registered in `McpHttpServer.ts`, mocked in `AgentContextBudget.test.ts`). The owner uses the `/bot-items`
  page (`bots/BotItemsPage.tsx`, route `_chat.bot-items.tsx`, opened from a bot's page) via RPCs
  `bots.items.*`; an owner comment or status change is queued into the item's chat as "[T4 item mail]".
  The item service keeps each bot's count of `needs_you` items on its settings record (`needsYou`), so the
  sidebar shows it on the bot's folder and as a total on the Bots header with no polling (`BotNeedsYouBadge`,
  one line marked `t4code` in `SidebarProjectFolderHeader.tsx`).
  Upkeep (Orca's Look around and Tidy-up): `bots/BotUpkeep.ts`, ticking on the `Scheduler` ("bot-upkeep").
  Bot fields `lookAround` / `tidyUp` (absent = on with defaults, as in Orca); each local-time slot runs once
  (recorded in `t4_bot_upkeep`) in one "<bot> · Upkeep" chat per bot, as a fresh session. Look-around runs
  leave Suggestions via MCP `t4_bot_suggest` (`t4_bot_suggestions` table); the Bot items page lists them with
  Start (sends the ask to a new bot chat) / Dismiss, and the bot dialog edits the schedules and runs either now
  (`BotUpkeepFields.tsx`, RPCs `bots.suggestions.*`, `bots.runUpkeep`).
  Feishu (Orca's Slack connector on Feishu; the only external channel so far): `bots/FeishuConnector.ts` on
  `@larksuiteoapi/node-sdk` (`protobufjs: false` in `pnpm-workspace.yaml` `allowBuilds`). Bot field `feishu`
  (app id, `appSecret` in the secret store as `bot-<id>-feishu-appSecret`, `allowedOpenIds`). "Connect Feishu"
  in the bot dialog (`BotFeishuFields.tsx`, RPC `bots.feishu.connect`) runs `registerApp`: the owner scans a QR
  with their Feishu account, the app is saved and their open id allowed. A `LarkChannel` per bot (long
  connection, synced on the `Scheduler`) turns DMs / group @mentions into bot chats (one per DM or group topic,
  `t4_bot_feishu_threads`; user message id `bot-feishu:<botId>:<chatId>:<messageId>`), and each finished run's
  final message is replied there (NO_REPLY posts nothing; failures and waits get a short note). All local: the
  long connection and the Open API calls go from this machine to Feishu, no relay. Bots post on their own
  with MCP `t4_feishu_send` (text/files; no `to` = the conversation the chat answers, kept as `chat_id` /
  `last_message_id` in `t4_bot_feishu_threads`) and list groups with `t4_feishu_chats`.
  Bot mail (Orca's `orchestration send --to bot:<name>`): `bots/BotMail.ts`, MCP `t4_bot_list` / `t4_bot_send`
  (handoff / question / answer / status) queues "[T4 mail from bot X]" into the target's Home Chat (`homeThreadId`
  on the bot, set at create or on first mail), a new chat, a named chat, or an item's owning chat.
  Bot groups (Orca's group rooms): settings `botGroups`; `bots/BotGroups.ts` keeps posts and per-member chats
  ("Group · <name>", `t4_bot_group_posts` / `t4_bot_group_members`). An owner post asks members by reply mode
  (all / @-mentions only / one bot) plus anyone @-mentioned; each member's chat gets the posts it hasn't seen
  (message id `bot-group:<groupId>:<hop>:…`), its final message is posted back, and members it @-mentions are
  asked next, up to 4 hops. Page `/bot-groups` (`bots/BotGroupsPage.tsx`, polls the open room every 2.5 s),
  opened from "New bot group…" at the bottom of the Bots header's "+" menu (`?new=true` opens the form); RPCs `bots.groups.*`.
  Per-bot tools (Orca's `bot tools`): a bot's own MCP servers are upstream's per-project MCP overrides on its
  home project (`settings.updateProjectMcpServer`); `BotService.tools` / `setTool` (RPCs `bots.tools.*`) list
  them with the machine's inherited servers, which can be switched off for the bot (`BotToolsFields.tsx` in the
  bot dialog). The bot itself uses `t3_mcp_server_update` with its `projectId` (named in AGENTS.md). OAuth is
  upstream's MCP sign-in: a server that needs it shows a Sign in button in the chat that uses it.
  Sharing, templates and import (Orca's bot packages): `bots/BotPackages.ts`, opened from the Bots header's "+"
  menu (`BotSourcesDialogs.tsx`) and the bot dialog's Export. A package (`BotPackage`, `.t4bot.json`) carries
  name, avatar, SOUL.md, skills, own MCP tool addresses and schedules, never memory or secrets. Templates are
  Orca's catalog, generated into `botTemplateCatalog.ts` (regenerate, don't hand-edit). New bots from either
  get their skills in `.claude/skills` and `.agents/skills` and a SETUP.md before their first chat
  (`BotService.create` `prepare` / `kickoff` options). "From another app" lists OpenClaw / Hermes bots here and
  starts a bot whose first chat follows Orca's import guide, reading the old files only through
  `t4_bot_import_read` (refuses key/login/database files, drops secret-looking lines). RPCs `bots.templates`,
  `bots.fromTemplate`, `bots.export`, `bots.importPackage`, `bots.importSources`, `bots.importFromApp`.
  Sidebar marks (Orca's bot sidebar): a bot folder lists its Home Chat first, each chat shows its source
  (`bots/BotChatSourceIcon.tsx`: Home Chat by id, Feishu / group / upkeep by the titles the server gives them,
  so keep those title prefixes), and under each chat its workers: threads in other projects it started or
  messaged (`bots/BotWorkers.ts` watches `message.updated` for a `senderThreadId` in a bot's home and keeps
  the newest 40 on the bot's `workers`; `bots/BotWorkerRows.tsx`, one block marked `t4code` in `Sidebar.tsx`).
  Feishu chats are titled `Feishu · #<group> · …` or `Feishu · <person> · …`.
- Subagents in the sidebar (as in Orca): a project thread's row lists only its running subagents (and the open
  one); a bot chat's row keeps finished ones too (running + newest 3, then "Show N more"). A click opens the
  subagent's conversation (`components/sidebar/SidebarSubagentRows.tsx`, `renderSubagentRows` in `Sidebar.tsx`,
  marked `t4code`). Cold shells leave idle subagents out, so each shown row mounts them from its `threadFamilies`
  read. A provider-native subagent has no run, so its failed state (and running, while the parent's own run is
  active) is known only from the parent's detail: loaded while the parent is open, and for running-only rows also
  while the parent runs.
- Status badge (states after Orca's `AgentStateDot`) on the bottom-left corner of the agent icon, half its
  height, on folder thread rows, subagent rows and bot worker rows (`SidebarAgentStatus` in
  `sidebar/SidebarStatusGlyph{.tsx,.logic.ts}`; the full-size glyph stands in when there is no icon); a finished thread
  keeps its check after it is read. The provider instance badge moves to the top corner. `SidebarThreadRow.tsx` also
  draws the working icon of cards with the glyph, and a folder row's time slot keeps only the status label (lines
  marked `t4code`). Tree lines of folder rows drop from the agent icon's middle (`ms-[42px]`);
  each subagent and worker row draws its own elbow, with no trunk joining siblings.
- Agent icon before the title on one-line and folder thread rows (the card layout keeps its own "agents" item): one
  overlapping icon per agent the thread used, current first (leftmost), deduplicated by agent rather than provider instance
  (`sidebar/sidebarAgentStack.ts`, `SidebarProviderStack` in `SidebarThreadRow.tsx`, lines marked `t4code`).
- Grouped `@` list: headers Bots / Chats / Machines / Models / Projects / Files
  (`chat/composerMenuGroups.ts`). Bots (their home projects, listed before anything is typed) are built in
  `chat/useComposerMenuItems.ts` and left out of Projects; lines marked `t4code` there and in
  `chat/ComposerCommandMenu.tsx`. The Bots header "+" menu items carry icons (`sidebar/SidebarBotsShelf.tsx`).
- `@` a bot asks it (Orca's `bot-mention-context`): `apps/server/src/bots/botMentions.ts` finds bot home paths and thread
  chips of bot chats in a message at turn start / steer and tells the agent who the bot is and how to ask it
  (`t4_ask`) instead of reading its history;
  a closed picked chat is refused, never rerouted. Hooks marked `t4code` in `ProviderTurn{Start,Control}Service.ts` and `restartSteerPrompt.ts`.
  MCP `t4_ask` (`bots/BotAsks.ts`, any agent, bot or thread) queues the question there (message id
  `t4-ask:<asker>:<nonce>`) within the caller's modes; when that run ends its final message (asked to be a short summary,
  cut at 4000 characters) is queued back into the asking chat as "[T4 answer from chat …]", failures and stops too.
  An ordinary thread chip says: newest page first, then ask the thread (`composerContextReferences.ts`, `threadNote`;
  upstream pages through it). The chip shows the bot's name (`bots/BotMentionChipContent.tsx`, in `FileTagChip.tsx`).
- Side chat shortcut: command `chat.sideChat`, default `mod+alt+c`, rebindable in Keybindings settings (contracts and
  shared `keybindings.ts`, label in `KeybindingsSettings.logic.ts`, `useChatShortcuts.ts`, `ChatView.tsx`; lines
  marked `t4code`).
- Composer height follows its width: from 56rem wide (Chat width Wide / Full on a large window) an empty composer is four
  lines tall instead of two (editor `className` in `ChatComposer.tsx`, marked `t4code`).
- Quick chat (desktop only): a system-wide shortcut (client settings `quickChatEnabled` / `quickChatShortcut`, default
  Ctrl+Alt+Q) or the tray's "Quick chat" shows a floating see-through box over any app, with the reply, approvals and
  questions below it, and "Open in T4 Code". One frameless always-on-top window whose height follows its content, drawn by
  the main page like a thread pop-out (`apps/web/src/quickChat/`, mounted in `routes/__root.tsx`;
  `apps/desktop/src/window/{DesktopQuickChat,QuickChatWindow}.ts`, `ipc/methods/quickChat.ts`, `DesktopBridge.quickChat`).
  Its size observer must be the quick window's own: the main page's stop while that window is minimized. Each chat is a
  normal thread in the picked project's local checkout, "No project" at first. Files (paperclip, paste, drop) wait in the
  store and upload on send, once the environment is known (`quickChatFiles.ts`). The box is the composer's own
  editor, `@` / `$` / `/` menu and voice input (`QuickChatInput.tsx`; chip records in `quickChatContexts.ts`); auto translation
  follows the global setting only (no per-chat switch). The model button (`QuickChatModelList.tsx`, `quickChatModel.ts`) opens
  the app picker's list and effort column inside the page, since a popup would be cut off by the window; the pick is kept in
  `localStorage` for new quick chats, ahead of the project's default model, and changes the open chat from its next message. Its see-through page is a style sheet, not
  inline styles, which the theme mirroring overwrites; `syncAppearance` must skip the window too. `t4code://quick-chat?prompt=…` (dev:
  `t4code-dev:`; a PowerToys Command Palette bookmark with `{query}`) opens it on a new chat with the box filled, read by the
  prompt-link rules (`parseThreadLinkPrompt`) and never sent, since any web page can open such a link: `DesktopClerk.ts`
  `openAppLink` → `DesktopQuickChat.openLink`. The page pulls the request (`quickChat.takeRequest`) on the
  `quick-chat.open` action and once when it mounts, so one made while the app starts is kept. Settings row `settings/QuickChatSettings.tsx`
  (Labs). Lines marked `t4code` in desktop `app/{DesktopApp,DesktopClerk}.ts`, `main.ts`, `preload.ts`, `ipc/{channels,DesktopIpcHandlers}.ts`,
  `ipc/methods/clientSettings.ts`, `window/{DesktopWindow,DesktopTray}.ts`; web `threadPopoutStore.ts` and
  `ThreadPopoutHost.tsx` (exported helpers), `ThreadNotificationCoordinator.tsx`, `LabsSettingsPanel.tsx`,
  `settingsSearch.ts`; contracts `ipc.ts`, `settings.ts`.
- Terminal font picker: already upstream (`TypographySettings.tsx`, `FontFamilyPicker.tsx`).

## Desktop dev

`dev:desktop` (the VS Code "Desktop: dev" launch) runs the **built** server `apps/server/dist/bin.mjs`,
built once at startup; web changes hot-reload but server edits do not. Rebuild with
`cd apps/server && vp run build`; Electron restarts the backend when `dist/bin.mjs` changes.

## ONES API

Endpoints are the ones verified against the real private deployment in `e:/workspace/kika`
(`docs/ones-api-notes.md` there). `apps/server/src/issues/OnesClient.ts` is a direct port; do not switch
to unverified endpoints (e.g. `project_in` filters) without probing the server first. Verified here
since: graphql `projects { uuid name }`, task fields `project{uuid} descriptionText serverUpdateStamp`,
`GET .../team/{team}/task_statuses`, `POST .../task/{uuid}/send_message` (`{ uuid: <8 random chars>, content_type: 1, text: <html> }`),
`GET .../task/{uuid}/transitions` (`{ transitions: [{ uuid, end_status_uuid }] }` from the current status),
`POST .../task/{uuid}/new_transit` (`{ transition_uuid }`), `GET .../task/{uuid}/messages` (`{ messages: [...] }`, uploads are
`discussion` messages with a `resource`), and `GET .../res/attachment/{uuid}` (JSON metadata whose
presigned `url` serves the bytes).

## Packaging (Windows)

`pnpm dist:desktop:win:x64` writes `release/T4-Code-<version>-x64.exe`. On this machine it needs the
MSVC Spectre libraries (VS Build Tools component `VC.Runtimes.x86.x64.Spectre`), the npmmirror binary
mirrors (`ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/`,
`ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/`), and `TEMP`/`TMP`/`TMPDIR` pointed at a
directory with no `node_modules` above it (e.g. `E:\tmp\t4build`), because `C:\Users\linsj\node_modules`
makes the sidecar self-containment check refuse. Local builds have no update feed.

Publish the installer from the Actions menu ("Desktop: publish installer to GitHub", `.vscode/launch.json`) or with
`node scripts/t4-publish-release.mjs [-m "note"] [--dry-run]`: it creates, or on an existing tag replaces the assets and
notes of, the GitHub release `t4code-v<version>-<date>` with the exe, blockmap and `latest.yml`, records the commit and
SHA-256, lists our commits since the previous release as notes unless `-m` is given, and uses the token git already stores
for `git push` when `gh` is not logged in. Push the commit first.
