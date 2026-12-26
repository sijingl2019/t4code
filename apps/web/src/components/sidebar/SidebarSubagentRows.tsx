import { useAtomValue } from "@effect/atom-react";
import { scopedThreadKey, scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  arrayElementsEqual,
  parseThreadKey,
  threadKey,
} from "@t3tools/client-runtime/state/entities";
import { threadRuntimeIsActive } from "@t3tools/client-runtime/state/models";
import { selectEnvironmentQueryData } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/shell";
import { resolveThreadActivityTimestamp } from "@t3tools/client-runtime/state/thread-sort";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { OrchestrationV2ThreadFamily } from "@t3tools/contracts/orchestrationV2";
import * as Atom from "effect/reactivity/Atom";
import { useGT } from "gt-react";
import { ChevronDownIcon } from "lucide-react";
import { useEffect, useState } from "react";

import { cn } from "~/lib/utils";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { useQuietThreadProjection } from "~/state/entities";
import { environmentThreadShells, threadFamilies } from "~/state/threads";
import { getTriggerDisplayModelName } from "../chat/providerIconUtils";
import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarAgentStatus } from "./SidebarStatusGlyph";
import { resolveSubagentRowStatus, selectSubagentRows } from "./SidebarSubagentRows.logic";
import { RelativeTimeLabel, type SidebarProviderEntry } from "./SidebarThreadRow";

const NO_SHELLS: ReadonlyArray<EnvironmentThreadShell> = [];
const NO_READS: ReadonlyArray<OrchestrationV2ThreadFamily> = [];

const subagentsByParentAtom = Atom.make((get) => {
  const byParent = new Map<string, EnvironmentThreadShell[]>();
  for (const shell of get(environmentThreadShells.quietThreadShellsAtom)) {
    const { parentThreadId, relationshipToParent } = shell.lineage;
    if (relationshipToParent !== "subagent" || parentThreadId === null) continue;
    if (shell.archivedAt !== null) continue;
    const key = threadKey({ environmentId: shell.environmentId, threadId: parentThreadId });
    const siblings = byParent.get(key);
    if (siblings) siblings.push(shell);
    else byParent.set(key, [shell]);
  }
  return byParent;
}).pipe(Atom.withLabel("sidebar-subagents-by-parent"));

const subagentsAtom = Atom.family((parentKey: string) => {
  let previous = NO_SHELLS;
  return Atom.make((get) => {
    const next = get(subagentsByParentAtom).get(parentKey) ?? NO_SHELLS;
    if (!arrayElementsEqual(previous, next)) previous = next;
    return previous;
  }).pipe(Atom.withLabel(`sidebar-subagents:${parentKey}`));
});

// Only the thread's own subagents: the rest of its family (older settled forks) would grow the shelves.
const omittedSubagentsAtom = Atom.family((parentKey: string) => {
  const parent = parseThreadKey(parentKey);
  return Atom.make((get) => {
    const family = selectEnvironmentQueryData(
      get(threadFamilies.familyAtom(parent.environmentId, parent.threadId)),
    );
    if (family === null) return NO_READS;
    const threads = family.threads.filter(
      ({ lineage }) =>
        lineage.relationshipToParent === "subagent" && lineage.parentThreadId === parent.threadId,
    );
    return threads.length === 0 ? NO_READS : [{ ...family, threads }];
  }).pipe(Atom.withLabel(`sidebar-omitted-subagents:${parentKey}`));
});

/** The subagents a thread started, hung under its row as Orca does. */
export function SidebarSubagentRows(props: {
  thread: EnvironmentThreadShell;
  routeThreadKey: string | null;
  inFolder: boolean;
  /** Leave finished subagents out, except the open one. */
  runningOnly: boolean;
  /** Rows keep their space but not their ink while a drag moves the rows around them. */
  dragging: boolean;
  providerEntryByInstanceId: ReadonlyMap<string, SidebarProviderEntry>;
  onOpen: (threadRef: ScopedThreadRef) => unknown;
}) {
  const gt = useGT();
  const { thread } = props;
  const parentRef = scopeThreadRef(thread.environmentId, thread.id);
  // Atoms key threads differently from routes and rows.
  const parentAtomKey = threadKey(parentRef);
  const parentKey = scopedThreadKey(parentRef);
  const [expanded, setExpanded] = useState(false);
  const subagents = useAtomValue(subagentsAtom(parentAtomKey));
  // Reading a thread that isn't open subscribes to its detail. Running-only rows need that while the
  // parent runs: only its record says whether a provider-native subagent (no run) is still going.
  const needsParentRecord =
    props.runningOnly &&
    threadRuntimeIsActive(thread.runtime) &&
    subagents.some((shell) => shell.latestRun === null);
  const tasks = useQuietThreadProjection(
    props.routeThreadKey === parentKey || needsParentRecord ? parentRef : null,
  )?.projection.subagents;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- holds the idle subagents the shell leaves out in the thread family registry while the row shows
  useEffect(() => {
    const { environmentId } = parseThreadKey(parentAtomKey);
    return threadFamilies.mountRows(
      appAtomRegistry,
      environmentId,
      `sidebar-subagents:${parentAtomKey}`,
      omittedSubagentsAtom(parentAtomKey),
    );
  }, [parentAtomKey]);
  if (subagents.length === 0) return null;

  const { visible, foldedCount } = selectSubagentRows(
    subagents.map((shell) => {
      const rowKey = scopedThreadKey(scopeThreadRef(shell.environmentId, shell.id));
      return {
        shell,
        rowKey,
        createdAt: shell.createdAt,
        isOpen: rowKey === props.routeThreadKey,
        status: resolveSubagentRowStatus({
          // Follow-ups share a child thread; the newest task is its state.
          taskStatus: tasks?.findLast((task) => task.childThreadId === shell.id)?.status,
          pendingInParent: thread.pendingBackgroundTasks.some(
            (task) => task.kind === "subagent" && task.childThreadId === shell.id,
          ),
          runActive: threadRuntimeIsActive(shell.runtime),
          runStatus: shell.latestRun?.status,
        }),
      };
    }),
    expanded,
    props.runningOnly,
  );
  // The tree line drops from the middle of the parent row's agent icon.
  const indent = props.inFolder ? "ms-[42px]" : "ms-5";
  return (
    <>
      {visible.map(({ shell, rowKey, isOpen, status }) => {
        const entry = props.providerEntryByInstanceId.get(shell.modelSelection.instanceId);
        const model = entry?.models.find(({ slug }) => slug === shell.modelSelection.model);
        const modelLabel = model
          ? getTriggerDisplayModelName(model, entry?.driverKind)
          : shell.modelSelection.model;
        const statusLabel =
          status === "running"
            ? gt({ context: "agent status" })`Running`
            : status === "failed"
              ? gt({ context: "agent status" })`Failed`
              : undefined;
        return (
          <li
            key={rowKey}
            // Each row draws its own elbow: no trunk joins siblings.
            className={cn(
              "@container relative list-none ps-3 before:pointer-events-none before:absolute before:-top-2 before:left-0 before:h-[22px] before:w-2 before:rounded-bl-sm before:border-b before:border-l before:border-muted-foreground/40",
              indent,
              props.dragging && "invisible",
            )}
          >
            <SharedTooltipTrigger
              side="right"
              label={`${shell.title} · ${modelLabel}`}
              render={
                <button
                  type="button"
                  data-sidebar-row={rowKey}
                  data-sidebar-parent={parentKey}
                  aria-current={isOpen ? "page" : undefined}
                  onClick={() => props.onOpen(scopeThreadRef(shell.environmentId, shell.id))}
                  className={cn(
                    "flex h-7 w-full cursor-pointer items-center gap-1.5 rounded-(--control-radius) ps-1.5 pe-2.5 text-start text-xs outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    isOpen
                      ? "bg-sidebar-row-active text-sidebar-foreground"
                      : "text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground",
                  )}
                />
              }
            >
              <SidebarAgentStatus
                label={statusLabel}
                state={
                  status === "running"
                    ? "working"
                    : status === "failed"
                      ? "failed"
                      : shell.latestRun?.status === "interrupted" ||
                          shell.latestRun?.status === "cancelled"
                        ? "interrupted"
                        : "done"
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
              <span className="hidden max-w-2/5 shrink-0 truncate text-2xs text-secondary-label @[15rem]:inline">
                {modelLabel}
              </span>
              <span className="shrink-0 text-2xs text-secondary-label tabular-nums">
                <RelativeTimeLabel timestamp={resolveThreadActivityTimestamp(shell)} />
              </span>
            </SharedTooltipTrigger>
          </li>
        );
      })}
      {foldedCount > 0 ? (
        <li className={cn("list-none ps-3", indent, props.dragging && "invisible")}>
          <button
            type="button"
            data-sidebar-row={`${parentKey}:subagents-more`}
            data-sidebar-parent={parentKey}
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
            className="flex h-7 w-full cursor-pointer items-center gap-1.5 rounded-(--control-radius) ps-1 text-start text-xs text-sidebar-muted-foreground outline-none hover:bg-sidebar-row-hover hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <ChevronDownIcon
              aria-hidden
              className={cn("size-3.5 shrink-0", expanded && "rotate-180")}
            />
            {expanded ? gt`Show less` : gt`Show ${{ count: foldedCount }} more`}
          </button>
        </li>
      ) : null}
    </>
  );
}
