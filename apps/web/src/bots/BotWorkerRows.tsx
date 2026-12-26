import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";

import { ProviderInstanceIcon } from "~/components/chat/ProviderInstanceIcon";
import { resolveThreadListRowStatus } from "@t3tools/client-runtime/state/thread-status";
import { SidebarAgentStatus } from "~/components/sidebar/SidebarStatusGlyph";
import { resolveThreadGlyphState } from "~/components/sidebar/SidebarStatusGlyph.logic";
import type { SidebarProviderEntry } from "~/components/sidebar/SidebarThreadRow";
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
  providerEntryByInstanceId: ReadonlyMap<string, SidebarProviderEntry>;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const shells = useQuietThreadShells();
  const workers =
    useServerConfigs()
      .get(props.environmentId)
      ?.settings?.bots.find((bot) => bot.projectId === props.projectId)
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
      {rows.map((shell) => {
        const state = resolveThreadGlyphState(
          resolveThreadListRowStatus(shell),
          shell.latestRun?.status,
        );
        const entry = props.providerEntryByInstanceId.get(
          shell.runtime?.providerInstanceId ?? shell.modelSelection.instanceId,
        );
        return (
          // Each row draws its own elbow from the parent chat's agent icon.
          <li
            key={shell.id}
            className="relative ms-[42px] list-none ps-3 before:pointer-events-none before:absolute before:-top-2 before:left-0 before:h-[26px] before:w-2 before:rounded-bl-sm before:border-b before:border-l before:border-muted-foreground/40"
          >
            <button
              type="button"
              onClick={() =>
                void navigate({
                  to: "/$environmentId/$threadId",
                  params: buildThreadRouteParams(scopeThreadRef(props.environmentId, shell.id)),
                })
              }
              className="flex h-9 w-full items-center gap-1.5 rounded-(--control-radius) ps-1.5 pe-2.5 text-start text-xs text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground"
            >
              <SidebarAgentStatus
                state={state}
                label={
                  state === "working"
                    ? gt({ context: "agent status" })`Running`
                    : state === "failed"
                      ? gt({ context: "agent status" })`Failed`
                      : undefined
                }
              >
                {entry ? (
                  <ProviderInstanceIcon
                    driverKind={entry.driverKind}
                    displayName={entry.displayName}
                    accentColor={entry.accentColor}
                    acpRegistryAgentId={entry.acpRegistryAgentId}
                    acpRegistryIconUrl={entry.acpRegistryIconUrl}
                    size="compact"
                    iconClassName="opacity-60"
                  />
                ) : null}
              </SidebarAgentStatus>
              <span className="min-w-0 flex-1 truncate">{shell.title}</span>
            </button>
          </li>
        );
      })}
    </>
  );
}
