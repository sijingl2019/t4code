/* oxlint-disable t3code/no-untranslated-copy -- t4code-only UI is not translated yet; keep the merge scoped. */
import { useNavigate } from "@tanstack/react-router";
import { ListTodoIcon, PlusIcon, UsersIcon } from "lucide-react";
import { useState } from "react";

import { BotDialog } from "../../bots/BotDialog";
import { cn } from "../../lib/utils";
import { useServerConfigs } from "../../state/entities";
import { usePrimaryEnvironmentId } from "../../state/environments";
import { Button } from "../ui/button";

/** `environmentId:projectId` of every bot's home project, across connected environments. */
export function useBotProjectKeys(): ReadonlySet<string> {
  const keys = new Set<string>();
  for (const [environmentId, config] of useServerConfigs()) {
    for (const bot of config.settings.bots ?? []) keys.add(`${environmentId}:${bot.projectId}`);
  }
  return keys;
}

/** How many items wait on the owner, as a small amber count; nothing when none. */
export function BotNeedsYouBadge(props: { count: number | undefined }) {
  if (!props.count) return null;
  return (
    <span
      aria-label={` waiting on you`}
      className="shrink-0 rounded-full bg-warning/16 px-1.5 text-xs font-medium tabular-nums text-warning-foreground"
    >
      {props.count}
    </span>
  );
}

/** Header of the Bots shelf at the top of the folders, with its New bot button. */
export function SidebarBotsShelfHeader(props: { className?: string | undefined }) {
  const environmentId = usePrimaryEnvironmentId();
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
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
      Bots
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
          <Button
            size="icon-xs"
            variant="ghost-muted"
            aria-label="New bot"
            onClick={() => setCreating(true)}
          >
            <PlusIcon aria-hidden />
          </Button>
        </span>
      ) : null}
      {creating && environmentId ? (
        <BotDialog environmentId={environmentId} onClose={() => setCreating(false)} />
      ) : null}
    </li>
  );
}

/** Label above the plain project folders, shown only under a Bots shelf. */
export function SidebarProjectsLabel() {
  return (
    <li className="relative mx-0.5 mt-3 flex h-8 list-none items-center px-(--sidebar-row-content-inset) text-xs font-medium text-sidebar-muted-foreground">
      Projects
    </li>
  );
}
