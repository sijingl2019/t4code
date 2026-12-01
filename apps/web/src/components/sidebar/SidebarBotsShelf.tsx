/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import { useNavigate } from "@tanstack/react-router";
import { ChevronDownIcon, ListTodoIcon, PlusIcon, Settings2Icon, UsersIcon } from "lucide-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import * as Schema from "effect/Schema";
import { useRef, useState } from "react";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { CollapsibleSectionHeader } from "../ui/collapsible-section-header";

import { BotDialog } from "../../bots/BotDialog";
import { BotImportAppDialog, BotTemplatesDialog } from "../../bots/BotSourcesDialogs";
import { cn } from "../../lib/utils";
import { useServerConfigs } from "../../state/entities";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { serverEnvironment } from "../../state/server";
import { useAtomCommand } from "../../state/use-atom-command";
import { buildThreadRouteParams } from "../../threadRoutes";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

/** Every bot's Home Chat id (if any) by `environmentId:projectId` of its home project. */
export function useBotProjectKeys(): ReadonlyMap<string, string | undefined> {
  const keys = new Map<string, string | undefined>();
  for (const [environmentId, config] of useServerConfigs()) {
    for (const bot of config.settings.bots ?? []) {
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

/** Header of the Bots shelf at the top of the folders, with its New bot button. */
export function SidebarBotsShelfHeader(props: {
  className?: string | undefined;
  expanded: boolean;
  onToggle: () => void;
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
  const needsYou = environmentId
    ? (configs.get(environmentId)?.settings.bots ?? []).reduce(
        (sum, bot) => sum + (bot.needsYou ?? 0),
        0,
      )
    : 0;
  return (
    <li
      className={cn(
        "relative mx-0.5 flex h-8 list-none items-center justify-between px-(--sidebar-row-content-inset) text-xs font-medium text-sidebar-muted-foreground",
        props.className,
      )}
    >
      <button
        type="button"
        aria-expanded={props.expanded}
        onClick={props.onToggle}
        className="flex h-8 cursor-pointer items-center gap-1 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/70"
      >
        Bots
        <ChevronDownIcon
          aria-hidden
          className={cn("size-3 shrink-0 transition-transform", !props.expanded && "-rotate-90")}
        />
      </button>
      {environmentId ? (
        <span className="flex items-center gap-1">
          <BotNeedsYouBadge count={needsYou} />
          <Button
            size="icon-xs"
            variant="ghost-muted"
            aria-label="Bot items"
            onClick={() => void navigate({ to: "/bot-items" })}
          >
            <ListTodoIcon aria-hidden />
          </Button>
          <Button
            size="icon-xs"
            variant="ghost-muted"
            aria-label="Bot groups"
            onClick={() => void navigate({ to: "/bot-groups" })}
          >
            <UsersIcon aria-hidden />
          </Button>
          <Menu>
            <MenuTrigger
              render={<Button size="icon-xs" variant="ghost-muted" aria-label="New bot" />}
            >
              <PlusIcon aria-hidden />
            </MenuTrigger>
            <MenuPopup align="end">
              <MenuItem onClick={() => setCreating("blank")}>New bot</MenuItem>
              <MenuItem onClick={() => setCreating("template")}>From a template…</MenuItem>
              <MenuItem onClick={() => fileInput.current?.click()}>Import a bot file…</MenuItem>
              <MenuItem onClick={() => setCreating("app")}>From another app…</MenuItem>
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

/** Collapsible header above the plain project folders. */
export function SidebarProjectsLabel(props: { expanded: boolean; onToggle: () => void }) {
  return (
    <li className="relative mx-0.5 mt-3 h-8 list-none">
      <CollapsibleSectionHeader onClick={props.onToggle} expanded={props.expanded}>
        Projects
      </CollapsibleSectionHeader>
    </li>
  );
}

export function useBotsShelfExpanded() {
  return useLocalStorage("t4code:sidebar:bots-expanded", true, Schema.Boolean);
}

export function useProjectsShelfExpanded() {
  return useLocalStorage("t4code:sidebar:projects-expanded", true, Schema.Boolean);
}
