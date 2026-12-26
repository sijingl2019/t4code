/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { threadRuntimeIsActive } from "@t3tools/client-runtime/state/models";
import { type EnvironmentId } from "@t3tools/contracts/baseSchemas";
import {
  botLookAround,
  botTidyUp,
  type Bot,
  type BotFeishu,
  type BotItem,
  type BotSuggestion,
  type BotUpdateInput,
} from "@t3tools/contracts/bots";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { SidebarInset } from "../components/ui/sidebar";
import { Textarea } from "../components/ui/textarea";
import { toastManager } from "../components/ui/toast";
import { WorkspacePageContainer } from "../components/WorkspacePageContainer";
import { useSidebarProjectGroups } from "../hooks/useSidebarProjectGroups";
import { cn } from "../lib/utils";
import { usePrimaryEnvironmentId } from "../state/environments";
import { useQuietThreadShells, useServerConfigs } from "../state/entities";
import { serverEnvironment } from "../state/server";
import { useAtomCommand } from "../state/use-atom-command";
import { buildThreadRouteParams } from "../threadRoutes";
import { ProjectDefaultsSettings } from "../components/settings/ProjectDefaultsSettings";
import { SettingsScopeProvider } from "../components/settings/SettingsScopeContext";
import { BotFeishuFields } from "./BotFeishuFields";
import { BotToolsFields } from "./BotToolsFields";
import { BotUpkeepFields } from "./BotUpkeepFields";

const TABS = [
  ["overview", "Overview"],
  ["identity", "Identity"],
  ["memory", "Memory"],
  ["automations", "Automations"],
  ["tools", "Tools"],
  ["channels", "Channels"],
] as const;
type Tab = (typeof TABS)[number][0];

// Session-only: the tab a bot's page was last on, so coming back from Settings ("Change" model) keeps it.
const lastTabs = new Map<string, Tab>();

/** The /bots/$botId page: one bot's work, who it is, what it remembers, and how it is reached. */
export function BotPage(props: { botId: string }) {
  const environmentId = usePrimaryEnvironmentId();
  const bot = useServerConfigs()
    .get(environmentId ?? ("" as EnvironmentId))
    ?.settings.bots.find((entry) => entry.id === props.botId);
  const [tab, setTabState] = useState<Tab>(() => lastTabs.get(props.botId) ?? "overview");
  const setTab = (next: Tab) => {
    lastTabs.set(props.botId, next);
    setTabState(next);
  };
  return (
    <SidebarInset className="h-dvh min-h-0 overflow-y-auto overscroll-y-none">
      <WorkspacePageContainer width="expanded">
        {environmentId === null || bot === undefined ? (
          <p className="text-sm text-muted-foreground">
            {environmentId === null ? "Connecting…" : "This bot no longer exists."}
          </p>
        ) : (
          <div className="grid gap-4">
            <h1 className="text-lg font-semibold">
              {bot.avatar} {bot.name}
            </h1>
            <nav className="flex flex-wrap gap-1 border-b">
              {TABS.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={cn(
                    "-mb-px border-b-2 px-3 py-1.5 text-sm",
                    tab === id
                      ? "border-primary font-medium"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </nav>
            <BotTab key={tab} tab={tab} environmentId={environmentId} bot={bot} />
          </div>
        )}
      </WorkspacePageContainer>
    </SidebarInset>
  );
}

function BotTab(props: { tab: Tab; environmentId: EnvironmentId; bot: Bot }) {
  switch (props.tab) {
    case "overview":
      return <OverviewTab environmentId={props.environmentId} bot={props.bot} />;
    case "identity":
      return <IdentityTab environmentId={props.environmentId} bot={props.bot} />;
    case "memory":
      return <MemoryTab environmentId={props.environmentId} bot={props.bot} />;
    case "automations":
      return <AutomationsTab environmentId={props.environmentId} bot={props.bot} />;
    case "tools":
      return <BotToolsFields environmentId={props.environmentId} botId={props.bot.id} />;
    case "channels":
      return <ChannelsTab environmentId={props.environmentId} bot={props.bot} />;
  }
}

/** Saves part of the bot; returns whether it saved. */
function useSaveBot(environmentId: EnvironmentId, botId: string) {
  const updateBot = useAtomCommand(serverEnvironment.updateBot, { reportFailure: true });
  const [busy, setBusy] = useState(false);
  const save = async (patch: Omit<BotUpdateInput, "id">) => {
    setBusy(true);
    const result = await updateBot({ environmentId, input: { id: botId, ...patch } });
    setBusy(false);
    if (result._tag === "Success") toastManager.add({ type: "success", title: "Saved" });
    return result._tag === "Success";
  };
  return { save, busy };
}

/** SOUL.md, MEMORY.md and the home folder's path, read from the server once per tab. */
function useBotFiles(environmentId: EnvironmentId, botId: string) {
  const getBot = useAtomCommand(serverEnvironment.getBot, { reportFailure: true });
  const [files, setFiles] = useState<{ soul: string; memory: string; homePath: string } | null>(
    null,
  );
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- SOUL.md and MEMORY.md live in the bot's home on the server; read them when the tab opens
  useEffect(() => {
    let cancelled = false;
    void getBot({ environmentId, input: { id: botId } }).then((result) => {
      if (!cancelled && result._tag === "Success") setFiles(result.value);
    });
    return () => {
      cancelled = true;
    };
  }, [botId, environmentId, getBot]);
  return files;
}

function useOpenThread(environmentId: EnvironmentId) {
  const navigate = useNavigate();
  return (threadId: string) =>
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(
        scopeThreadRef(environmentId, threadId as Parameters<typeof scopeThreadRef>[1]),
      ),
    });
}

function OverviewTab(props: { environmentId: EnvironmentId; bot: Bot }) {
  const { environmentId, bot } = props;
  const listItems = useAtomCommand(serverEnvironment.listBotItems);
  const listSuggestions = useAtomCommand(serverEnvironment.listBotSuggestions);
  const openThread = useOpenThread(environmentId);
  const navigate = useNavigate();
  const chats = useQuietThreadShells()
    .filter((shell) => shell.projectId === bot.projectId && shell.environmentId === environmentId)
    .toSorted((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""))
    .slice(0, 8);
  const [items, setItems] = useState<ReadonlyArray<BotItem>>([]);
  const [suggestions, setSuggestions] = useState<ReadonlyArray<BotSuggestion>>([]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- items and suggestions live in the server's store; read them when the tab opens
  useEffect(() => {
    let cancelled = false;
    void listItems({ environmentId, input: { botId: bot.id } }).then((result) => {
      if (!cancelled && result._tag === "Success") setItems(result.value);
    });
    void listSuggestions({ environmentId, input: { botId: bot.id } }).then((result) => {
      if (!cancelled && result._tag === "Success") setSuggestions(result.value);
    });
    return () => {
      cancelled = true;
    };
  }, [bot.id, environmentId, listItems, listSuggestions]);

  const needsYou = items.filter((item) => item.status === "needs_you");
  const projectKey = useSidebarProjectGroups().find(
    (entry) => entry.id === bot.projectId && entry.environmentId === environmentId,
  )?.projectKey;
  return (
    <div className="grid gap-5">
      {projectKey ? (
        // The bot's agent is its home project's default model and permissions.
        <SettingsScopeProvider
          search={{ project: projectKey }}
          onChange={() => {}}
          singleEnvironment
        >
          <ProjectDefaultsSettings category="general" />
        </SettingsScopeProvider>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {bot.homeThreadId ? (
          <Button size="sm" onClick={() => openThread(bot.homeThreadId!)}>
            Open Home Chat
          </Button>
        ) : null}
        <Button size="sm" variant="outline" onClick={() => void navigate({ to: "/bot-items" })}>
          Items and suggestions
        </Button>
      </div>
      <section className="grid gap-1">
        <h2 className="text-sm font-medium">Waiting on you</h2>
        {needsYou.length === 0 ? (
          <p className="text-xs text-muted-foreground">Nothing.</p>
        ) : (
          needsYou.map((item) => (
            <button
              key={item.number}
              type="button"
              onClick={() => void navigate({ to: "/bot-items" })}
              className="truncate rounded-md px-2 py-1 text-left text-sm hover:bg-accent/50"
            >
              #{item.number} {item.title}
              {item.asks[0] ? (
                <span className="text-muted-foreground"> · {item.asks[0].question}</span>
              ) : null}
            </button>
          ))
        )}
      </section>
      <section className="grid gap-1">
        <h2 className="text-sm font-medium">In progress</h2>
        {items.filter((item) => item.status !== "needs_you").length === 0 ? (
          <p className="text-xs text-muted-foreground">Nothing.</p>
        ) : (
          items
            .filter((item) => item.status !== "needs_you")
            .map((item) => (
              <p key={item.number} className="truncate px-2 text-sm">
                #{item.number} {item.title}
              </p>
            ))
        )}
      </section>
      {suggestions.length > 0 ? (
        <section className="grid gap-1">
          <h2 className="text-sm font-medium">Suggestions</h2>
          {suggestions.map((suggestion) => (
            <p key={suggestion.id} className="px-2 text-sm">
              {suggestion.title}{" "}
              <span className="text-xs text-muted-foreground">{suggestion.why}</span>
            </p>
          ))}
        </section>
      ) : null}
      <section className="grid gap-1">
        <h2 className="text-sm font-medium">Recent chats</h2>
        {chats.length === 0 ? (
          <p className="text-xs text-muted-foreground">No chats yet.</p>
        ) : (
          chats.map((chat) => (
            <button
              key={chat.id}
              type="button"
              onClick={() => openThread(chat.id)}
              className="flex items-center gap-2 rounded-md px-2 py-1 text-left text-sm hover:bg-accent/50"
            >
              <span
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  threadRuntimeIsActive(chat.runtime) ? "bg-info" : "bg-muted-foreground/40",
                )}
              />
              <span className="truncate">{chat.title}</span>
            </button>
          ))
        )}
      </section>
    </div>
  );
}

function IdentityTab(props: { environmentId: EnvironmentId; bot: Bot }) {
  const { environmentId, bot } = props;
  const files = useBotFiles(environmentId, bot.id);
  const { save, busy } = useSaveBot(environmentId, bot.id);
  const navigate = useNavigate();
  const group = useSidebarProjectGroups().find(
    (entry) => entry.id === bot.projectId && entry.environmentId === environmentId,
  );
  const deleteBot = useAtomCommand(serverEnvironment.deleteBot, { reportFailure: true });
  const exportBot = useAtomCommand(serverEnvironment.exportBot, { reportFailure: true });
  const [name, setName] = useState(bot.name);
  const [avatar, setAvatar] = useState(bot.avatar);
  const [soul, setSoul] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const model = group?.defaultModelSelection;

  const exportFile = async () => {
    const result = await exportBot({ environmentId, input: { id: bot.id } });
    if (result._tag !== "Success") return;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(result.value, null, 2)], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `${bot.name}.t4bot.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const remove = async () => {
    const result = await deleteBot({ environmentId, input: { id: bot.id } });
    if (result._tag === "Success") void navigate({ to: "/" });
  };

  return (
    <div className="grid max-w-2xl gap-4">
      <div className="flex gap-2">
        <Input
          aria-label="Avatar"
          className="w-14 text-center"
          value={avatar}
          maxLength={8}
          onChange={(event) => setAvatar(event.target.value)}
        />
        <Input
          aria-label="Name"
          value={name}
          maxLength={64}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <div className="flex items-center gap-2 text-sm">
        <span className="text-muted-foreground">Model:</span>
        <span>{model ? `${model.instanceId} · ${model.model}` : "the default model"}</span>
        {group ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              void navigate({
                to: "/projects/$projectKey",
                params: { projectKey: group.projectKey },
              })
            }
          >
            Change
          </Button>
        ) : null}
      </div>
      <label className="grid gap-1.5">
        <span className="text-xs font-medium text-muted-foreground">
          SOUL.md: what it is for, how it talks, what it must never do
        </span>
        <Textarea
          rows={12}
          value={soul ?? files?.soul ?? ""}
          disabled={files === null}
          onChange={(event) => setSoul(event.target.value)}
        />
      </label>
      {files ? <p className="text-xs text-muted-foreground">Home: {files.homePath}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={busy || files === null}
          onClick={() =>
            void save({
              ...(name.trim() && name.trim() !== bot.name ? { name: name.trim() } : {}),
              ...(avatar !== bot.avatar ? { avatar } : {}),
              ...(soul !== null && soul !== files?.soul ? { soul } : {}),
            })
          }
        >
          Save
        </Button>
        <Button variant="outline" onClick={() => void exportFile()}>
          Export
        </Button>
        <Button
          variant="destructive-outline"
          className="ml-auto"
          onClick={() => (confirmDelete ? void remove() : setConfirmDelete(true))}
        >
          {confirmDelete ? "Delete bot and its chats?" : "Delete bot"}
        </Button>
      </div>
    </div>
  );
}

function MemoryTab(props: { environmentId: EnvironmentId; bot: Bot }) {
  const files = useBotFiles(props.environmentId, props.bot.id);
  const { save, busy } = useSaveBot(props.environmentId, props.bot.id);
  const [memory, setMemory] = useState<string | null>(null);
  return (
    <div className="grid max-w-2xl gap-3">
      <p className="text-xs text-muted-foreground">
        MEMORY.md: one line per fact, newest first. The bot keeps it current; details live in
        memory/ in its home, and the nightly tidy-up keeps it short.
      </p>
      <Textarea
        rows={18}
        value={memory ?? files?.memory ?? ""}
        disabled={files === null}
        onChange={(event) => setMemory(event.target.value)}
      />
      <div>
        <Button
          disabled={busy || memory === null || memory === files?.memory}
          onClick={() => void save({ memory: memory ?? "" })}
        >
          Save
        </Button>
      </div>
    </div>
  );
}

function AutomationsTab(props: { environmentId: EnvironmentId; bot: Bot }) {
  const { environmentId, bot } = props;
  const { save, busy } = useSaveBot(environmentId, bot.id);
  const navigate = useNavigate();
  const [lookAround, setLookAround] = useState(botLookAround(bot));
  const [tidyUp, setTidyUp] = useState(botTidyUp(bot));
  const changed = lookAround !== botLookAround(bot) || tidyUp !== botTidyUp(bot);
  return (
    <div className="grid max-w-2xl gap-3">
      <BotUpkeepFields
        environmentId={environmentId}
        botId={bot.id}
        lookAround={lookAround}
        tidyUp={tidyUp}
        onLookAroundChange={setLookAround}
        onTidyUpChange={setTidyUp}
        onRan={() => undefined}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={busy || !changed} onClick={() => void save({ lookAround, tidyUp })}>
          Save
        </Button>
        <Button variant="ghost" onClick={() => void navigate({ to: "/settings/scheduled-tasks" })}>
          Scheduled tasks
        </Button>
        <span className="text-xs text-muted-foreground">
          Other schedules and webhooks the bot made are scheduled tasks in its home project.
        </span>
      </div>
    </div>
  );
}

function ChannelsTab(props: { environmentId: EnvironmentId; bot: Bot }) {
  const { environmentId, bot } = props;
  const { save, busy } = useSaveBot(environmentId, bot.id);
  const [feishu, setFeishu] = useState<BotFeishu | undefined>(undefined);
  return (
    <div className="grid max-w-2xl gap-3">
      <BotFeishuFields
        environmentId={environmentId}
        botId={bot.id}
        saved={bot.feishu}
        value={feishu}
        onChange={setFeishu}
        onUnlink={async () => {
          const saved = await save({ feishu: null });
          if (saved) setFeishu(undefined);
          return saved;
        }}
      />
      {feishu !== undefined ? (
        <div>
          <Button
            disabled={busy}
            onClick={() => void save({ feishu }).then((saved) => saved && setFeishu(undefined))}
          >
            Save
          </Button>
        </div>
      ) : null}
    </div>
  );
}
