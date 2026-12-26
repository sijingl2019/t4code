/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import { useNavigate } from "@tanstack/react-router";
import {
  ChevronDownIcon,
  DownloadIcon,
  FileUpIcon,
  LayoutTemplateIcon,
  PlusIcon,
  Settings2Icon,
  UsersIcon,
} from "lucide-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { DEFAULT_BOT_AVATAR, type Bot } from "@t3tools/contracts/bots";
import * as Schema from "effect/Schema";
import { useRef, useState } from "react";

import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { ProjectFavicon } from "../ProjectFavicon";
import { ShelfFilterMenu } from "./ShelfFilterMenu";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";

import { BotDialog } from "../../bots/BotDialog";
import { BotImportAppDialog, BotTemplatesDialog } from "../../bots/BotSourcesDialogs";
import { cn } from "../../lib/utils";
import { useServerConfigs } from "../../state/entities";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { buildThreadRouteParams } from "../../threadRoutes";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

/** Every bot's Home Chat id (if any) by `environmentId:projectId` of its home project. */
export function useBotProjectKeys(): ReadonlyMap<string, string | undefined> {
  const keys = new Map<string, string | undefined>();
  for (const [environmentId, config] of useServerConfigs()) {
    for (const bot of config.settings?.bots ?? []) {
      keys.set(`${environmentId}:${bot.projectId}`, bot.homeThreadId);
    }
  }
  return keys;
}

/** How many items wait on the owner, as a small amber count; nothing when none. */
export function BotNeedsYouBadge(props: { count: number | undefined }) {
  if (!props.count) return null;
  return (
    <span
      aria-label={`${props.count} waiting on you`}
      className="shrink-0 rounded-full bg-warning/16 px-1.5 text-xs font-medium tabular-nums text-warning-foreground"
    >
      {props.count}
    </span>
  );
}

/** Opens a bot's page: who it is, its memory, automations, tools and channels. */
export function BotPageButton(props: { botId: string; name: string }) {
  const navigate = useNavigate();
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            size="icon-xs"
            variant="ghost-muted"
            aria-label={`Settings for ${props.name}`}
            onClick={() => void navigate({ to: "/bots/$botId", params: { botId: props.botId } })}
          />
        }
      >
        <Settings2Icon aria-hidden />
      </TooltipTrigger>
      <TooltipPopup>Bot settings</TooltipPopup>
    </Tooltip>
  );
}

const SHELF_ROW_CLASS_NAME =
  "relative mx-0.5 flex h-8 list-none items-center justify-between px-2 text-xs font-medium text-sidebar-muted-foreground";

const MAX_STACKED_BOT_AVATARS = 4;
const MAX_STACKED_PROJECT_AVATARS = 10;

function ShelfToggleButton(props: { label: string; expanded: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      aria-expanded={props.expanded}
      onClick={props.onToggle}
      className="flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70"
    >
      <span className="text-2xs font-semibold uppercase tracking-wider">{props.label}</span>
      <ChevronDownIcon
        aria-hidden
        className={cn("size-3 shrink-0 transition-transform", !props.expanded && "-rotate-90")}
      />
    </button>
  );
}

interface BotAvatarEntry {
  readonly key: string;
  /** `environmentId:projectId` of the bot's home project, which its folder is matched by. */
  readonly projectKey: string;
  readonly bot: Bot;
}

function BotAvatarStack(props: { bots: readonly BotAvatarEntry[] }) {
  if (props.bots.length === 0) return null;
  const visibleBots = props.bots.slice(0, MAX_STACKED_BOT_AVATARS);
  return (
    <span
      data-testid="sidebar-bots-avatar-stack"
      aria-label={`${props.bots.length} ${props.bots.length === 1 ? "bot" : "bots"}`}
      className="inline-flex min-w-0 shrink items-center gap-1"
    >
      <span className="flex shrink-0 items-center -space-x-1.5" aria-hidden>
        {visibleBots.map(({ key, bot }) => (
          <span
            key={key}
            className="relative inline-flex size-4.5 items-center justify-center rounded-full bg-sidebar-control-surface text-3xs leading-none ring-1 ring-sidebar"
          >
            {bot.avatar.trim() || DEFAULT_BOT_AVATAR}
          </span>
        ))}
      </span>
      <span className="shrink-0 text-2xs tabular-nums text-sidebar-muted-foreground">
        {props.bots.length}
      </span>
    </span>
  );
}

/** Header of the Bots shelf at the top of the folders, with its New bot button. */
export function SidebarBotsShelfHeader(props: {
  className?: string | undefined;
  expanded: boolean;
  onToggle: () => void;
  /** Home project key of the one bot to list; null lists every bot. */
  selectedProjectKey?: string | null;
  onSelectProject?: (projectKey: string | null) => void;
}) {
  const environmentId = usePrimaryEnvironmentId();
  const [creating, setCreating] = useState<"blank" | "template" | "app" | null>(null);
  const navigate = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const importPackage = useAtomCommand(serverEnvironment.importBotPackage, { reportFailure: true });
  const importFile = async (file: File) => {
    if (!environmentId) return;
    const result = await importPackage({ environmentId, input: { json: await file.text() } });
    if (result._tag !== "Success") return;
    void navigate({
      to: "/$environmentId/$threadId",
      params: buildThreadRouteParams(scopeThreadRef(environmentId, result.value.threadId)),
    });
  };
  const configs = useServerConfigs();
  const botEntries: BotAvatarEntry[] = [];
  for (const [envId, config] of configs) {
    for (const bot of config.settings?.bots ?? []) {
      botEntries.push({ key: `${envId}:${bot.id}`, projectKey: `${envId}:${bot.projectId}`, bot });
    }
  }
  const selectedBot = botEntries.find((entry) => entry.projectKey === props.selectedProjectKey);
  const stack = <BotAvatarStack bots={selectedBot ? [selectedBot] : botEntries} />;
  const needsYou = environmentId
    ? (configs.get(environmentId)?.settings?.bots ?? []).reduce(
        (sum, bot) => sum + (bot.needsYou ?? 0),
        0,
      )
    : 0;
  return (
    <li className={cn(SHELF_ROW_CLASS_NAME, props.className)}>
      <span className="flex min-w-0 items-center gap-1.5">
        <ShelfToggleButton label="Bots" expanded={props.expanded} onToggle={props.onToggle} />
        {props.onSelectProject && botEntries.length > 0 ? (
          <ShelfFilterMenu
            ariaLabel="Filter bots"
            testId="sidebar-bots-filter"
            allLabel="All bots"
            options={botEntries.map((entry) => ({
              value: entry.projectKey,
              label: (
                <span className="flex max-w-56 items-center gap-2">
                  <span aria-hidden className="shrink-0 text-xs leading-none">
                    {entry.bot.avatar.trim() || DEFAULT_BOT_AVATAR}
                  </span>
                  <span className="truncate">{entry.bot.name}</span>
                </span>
              ),
            }))}
            value={selectedBot?.projectKey ?? null}
            onChange={props.onSelectProject}
          >
            {stack}
          </ShelfFilterMenu>
        ) : (
          stack
        )}
      </span>
      {environmentId ? (
        <span className="flex shrink-0 items-center gap-1">
          <BotNeedsYouBadge count={needsYou} />
          <Menu>
            <MenuTrigger
              render={<Button size="icon-xs" variant="ghost-muted" aria-label="New bot" />}
            >
              <PlusIcon aria-hidden />
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuItem onClick={() => setCreating("blank")}>
                <PlusIcon aria-hidden />
                New bot
              </MenuItem>
              <MenuItem onClick={() => setCreating("template")}>
                <LayoutTemplateIcon aria-hidden />
                From a template…
              </MenuItem>
              <MenuItem onClick={() => fileInput.current?.click()}>
                <FileUpIcon aria-hidden />
                Import a bot file…
              </MenuItem>
              <MenuItem onClick={() => setCreating("app")}>
                <DownloadIcon aria-hidden />
                From another app…
              </MenuItem>
              <MenuSeparator />
              <MenuItem onClick={() => void navigate({ to: "/bot-groups", search: { new: true } })}>
                <UsersIcon aria-hidden />
                New bot group…
              </MenuItem>
            </MenuPopup>
          </Menu>
          <input
            ref={fileInput}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void importFile(file);
            }}
          />
        </span>
      ) : null}
      {creating === "blank" && environmentId ? (
        <BotDialog environmentId={environmentId} onClose={() => setCreating(null)} />
      ) : null}
      {creating === "template" && environmentId ? (
        <BotTemplatesDialog environmentId={environmentId} onClose={() => setCreating(null)} />
      ) : null}
      {creating === "app" && environmentId ? (
        <BotImportAppDialog environmentId={environmentId} onClose={() => setCreating(null)} />
      ) : null}
    </li>
  );
}

/** Stacked project icons (at most 10, then a circled +) with a trailing count. */
export function ProjectAvatarStack(props: {
  projects: readonly SidebarProjectSnapshot[];
  count: number;
}) {
  if (props.projects.length === 0) return null;
  const visible = props.projects.slice(0, MAX_STACKED_PROJECT_AVATARS);
  const circle =
    "relative inline-flex size-4.5 items-center justify-center rounded-full bg-sidebar-control-surface ring-1 ring-sidebar";
  return (
    <span
      data-testid="sidebar-projects-avatar-stack"
      aria-label={`${props.projects.length} ${props.projects.length === 1 ? "project" : "projects"}`}
      className="inline-flex min-w-0 shrink items-center gap-1"
    >
      <span className="flex shrink-0 items-center -space-x-1.5" aria-hidden>
        {visible.map((project) => (
          <span key={project.projectKey} className={circle}>
            <ProjectFavicon
              project={project}
              fallbackProjects={groupIconFallbacks(project.memberProjects, project)}
              className="size-3 shrink-0"
            />
          </span>
        ))}
        {props.projects.length > visible.length ? (
          <span className={circle}>
            <PlusIcon className="size-3" />
          </span>
        ) : null}
      </span>
      <span className="shrink-0 text-2xs tabular-nums text-sidebar-muted-foreground">
        {props.count}
      </span>
    </span>
  );
}

/** Collapsible header above the plain project folders. */
export function SidebarProjectsLabel(props: {
  expanded: boolean;
  onToggle: () => void;
  onAddProject: () => void;
  projects: readonly SidebarProjectSnapshot[];
  /** Every project the menu can pick; `projects` is the ones currently listed. */
  filterProjects?: readonly SidebarProjectSnapshot[];
  selectedProjectKey?: string | null;
  onSelectProject?: (projectKey: string | null) => void;
}) {
  const stack = <ProjectAvatarStack projects={props.projects} count={props.projects.length} />;
  return (
    <li className={cn(SHELF_ROW_CLASS_NAME, "mt-3")}>
      <span className="flex min-w-0 items-center gap-1.5">
        <ShelfToggleButton label="Projects" expanded={props.expanded} onToggle={props.onToggle} />
        {props.onSelectProject && props.filterProjects && props.filterProjects.length > 0 ? (
          <ShelfFilterMenu
            ariaLabel="Filter projects"
            testId="sidebar-projects-filter"
            allLabel="All projects"
            options={props.filterProjects.map((project) => ({
              value: project.projectKey,
              label: (
                <span className="flex max-w-56 items-center gap-2">
                  <ProjectFavicon
                    project={project}
                    fallbackProjects={groupIconFallbacks(project.memberProjects, project)}
                    className="size-4 shrink-0"
                  />
                  <span className="truncate">{project.displayName}</span>
                </span>
              ),
            }))}
            value={props.selectedProjectKey ?? null}
            onChange={props.onSelectProject}
          >
            {stack}
          </ShelfFilterMenu>
        ) : (
          stack
        )}
      </span>
      <Button
        size="icon-xs"
        variant="ghost-muted"
        aria-label="Add project"
        onClick={props.onAddProject}
      >
        <PlusIcon aria-hidden />
      </Button>
    </li>
  );
}

export function useBotsShelfExpanded() {
  return useLocalStorage("t4code:sidebar:bots-expanded", true, Schema.Boolean);
}

export function useProjectsShelfExpanded() {
  return useLocalStorage("t4code:sidebar:projects-expanded", true, Schema.Boolean);
}
