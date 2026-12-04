import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { threadRuntimeIsActive } from "@t3tools/client-runtime/state/models";
import type { EnvironmentId } from "@t3tools/contracts";
import { useNavigate } from "@tanstack/react-router";

import { cn } from "~/lib/utils";
import { useQuietThreadShells, useServerConfigs } from "~/state/entities";
import { buildThreadRouteParams } from "~/threadRoutes";

/**
 * The workers one bot chat started or messaged in other projects, hung under that chat as Orca does.
 * Each row is a link to the worker's own thread, which also stays in its project's folder.
 */
export function BotWorkerRows(props: {
  environmentId: EnvironmentId;
  projectId: string;
  parentThreadId: string;
}) {
  const navigate = useNavigate();
  const shells = useQuietThreadShells();
  const workers =
    useServerConfigs()
      .get(props.environmentId)
      ?.settings.bots.find((bot) => bot.projectId === props.projectId)
      ?.workers?.filter((worker) => worker.parentThreadId === props.parentThreadId) ?? [];
  const rows = workers.flatMap((worker) => {
    const shell = shells.find(
      (entry) => entry.id === worker.threadId && entry.environmentId === props.environmentId,
    );
    // A delegated subagent already has its row (SidebarSubagentRows).
    return shell === undefined ||
      shell.archivedAt !== null ||
      shell.lineage.relationshipToParent === "subagent"
      ? []
      : [shell];
  });
  if (rows.length === 0) return null;
  return (
    <>
      {rows.map((shell, index) => {
        const running = threadRuntimeIsActive(shell.runtime);
        const failed = !running && shell.latestRun?.status === "failed";
        return (
          // Tree elbows from the parent chat's icon, like the terminal sidebar's groups.
          <li
            key={shell.id}
            className={cn(
              "relative ms-[42px] list-none ps-3 before:pointer-events-none before:absolute before:-top-2 before:left-0 before:h-[26px] before:w-2 before:rounded-bl-sm before:border-b before:border-l before:border-muted-foreground/40",
              index < rows.length - 1 &&
                "after:pointer-events-none after:absolute after:top-0 after:bottom-0 after:left-0 after:border-l after:border-muted-foreground/40",
            )}
          >
            <button
              type="button"
              onClick={() =>
                void navigate({
                  to: "/$environmentId/$threadId",
                  params: buildThreadRouteParams(scopeThreadRef(props.environmentId, shell.id)),
                })
              }
              className="flex h-9 w-full items-center gap-2 rounded-(--control-radius) ps-1.5 pe-2.5 text-start text-xs text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground"
            >
              <span
                className={cn(
                  "size-1.5 shrink-0 rounded-full",
                  running ? "bg-info" : failed ? "bg-error" : "bg-success/70",
                )}
              />
              <span className="min-w-0 flex-1 truncate">{shell.title}</span>
            </button>
          </li>
        );
      })}
    </>
  );
}
