import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import type { EditorId } from "@t3tools/contracts/editor";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ResolvedKeybindingsConfig } from "@t3tools/contracts/keybindings";
import { useGT } from "gt-react";
import { MessageSquareIcon } from "lucide-react";
import { lazy, Suspense } from "react";

import type { DraftId } from "~/composerDraftStore";
import { useRightPanelStore } from "~/rightPanelStore";
import { PanelTabCloseButton } from "~/components/ui/panel-tab-close-button";
import { SharedTooltipTrigger } from "~/components/ui/shared-tooltip";
import { useTheme } from "~/hooks/useTheme";
import { cn } from "~/lib/utils";
import { type ThreadFileTabs, useThreadFileTabsStore } from "~/threadFileTabsStore";
import { PierreEntryIcon } from "../chat/PierreEntryIcon";

const FilePreviewPanel = lazy(() => import("./FilePreviewPanel"));

const TAB_CLASS =
  "cursor-pointer group/tab flex h-6 max-w-36 shrink-0 items-center gap-0.5 rounded-md pr-2 pl-1.5 text-xs [-webkit-app-region:no-drag]";
const ACTIVE_TAB_CLASS = "bg-accent text-foreground";
const IDLE_TAB_CLASS = "text-muted-foreground hover:bg-accent/60 hover:text-foreground";

const fileTabActions = () => useThreadFileTabsStore.getState();

const fileName = (path: string) =>
  path.slice(Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1) || path;

/** t4code: the active file tab, drawn over the conversation (which stays mounted underneath). */
export function ThreadFileTabView(props: {
  readonly threadRef: ScopedThreadRef;
  readonly path: string;
  readonly revealRequestId: number;
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly projectName: string;
  readonly projectId: ProjectId | undefined;
  readonly composerDraftTarget: ScopedThreadRef | DraftId;
  readonly keybindings: ResolvedKeybindingsConfig;
  readonly availableEditors: ReadonlyArray<EditorId>;
  readonly pendingSurfaceIds: ReadonlySet<string>;
  readonly workspaceMutationId: string | null;
  readonly onPendingChange: (relativePath: string, pending: boolean) => void;
}) {
  const { threadRef } = props;
  return (
    <div className="absolute inset-0 z-20 flex min-h-0 flex-col bg-background">
      <Suspense fallback={null}>
        <FilePreviewPanel
          key={`${props.environmentId}:${props.cwd}`}
          environmentId={props.environmentId}
          cwd={props.cwd}
          projectName={props.projectName}
          projectId={props.projectId}
          threadRef={threadRef}
          composerDraftTarget={props.composerDraftTarget}
          keybindings={props.keybindings}
          availableEditors={props.availableEditors}
          openInShortcutEnabled
          relativePath={props.path}
          revealLine={null}
          revealRequestId={props.revealRequestId}
          onOpenFile={(path) => useThreadFileTabsStore.getState().open(threadRef, path)}
          // A folder crumb shows that folder in the Files panel's tree instead.
          onNavigateFolder={() => useRightPanelStore.getState().open(threadRef, "files")}
          folderTrail={undefined}
          onPendingChange={props.onPendingChange}
          selectedFilePending={props.pendingSurfaceIds.has(`file:${props.path}`)}
          workspaceMutationId={props.workspaceMutationId}
          hideExplorer
        />
      </Suspense>
    </div>
  );
}

/** t4code: the chat toggle and file tabs shown after the thread title. */
export function ThreadFileTabStrip(props: {
  readonly threadRef: ScopedThreadRef;
  readonly tabs: ThreadFileTabs;
  readonly pendingSurfaceIds: ReadonlySet<string>;
}) {
  const gt = useGT();
  const { resolvedTheme } = useTheme();
  const { threadRef, tabs } = props;
  if (tabs.paths.length === 0) return null;
  const { activate, close } = fileTabActions();
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none]">
      <SharedTooltipTrigger
        render={
          <button
            type="button"
            aria-label={gt`Show chat`}
            aria-pressed={tabs.active === null}
            onClick={() => activate(threadRef, null)}
            className={cn(
              "flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md",
              tabs.active === null ? ACTIVE_TAB_CLASS : IDLE_TAB_CLASS,
            )}
          />
        }
        label={gt`Show chat`}
      >
        <MessageSquareIcon className="size-3.5" />
      </SharedTooltipTrigger>
      {tabs.paths.map((path) => {
        const title = fileName(path);
        const active = tabs.active === path;
        return (
          <div
            key={path}
            data-active-tab={active}
            className={cn(TAB_CLASS, active ? ACTIVE_TAB_CLASS : IDLE_TAB_CLASS)}
            onClick={(event) => {
              if (event.target === event.currentTarget) activate(threadRef, path);
            }}
            onAuxClick={(event) => {
              if (event.button === 1) close(threadRef, path);
            }}
          >
            <PanelTabCloseButton
              label={gt`Close ${{ title }}`}
              onClick={() => close(threadRef, path)}
            >
              <PierreEntryIcon
                pathValue={path}
                kind="file"
                theme={resolvedTheme}
                className="size-3"
              />
              {props.pendingSurfaceIds.has(`file:${path}`) ? (
                <span
                  className="absolute -right-0.5 -bottom-0.5 size-1.5 rounded-full bg-current"
                  aria-hidden
                />
              ) : null}
            </PanelTabCloseButton>
            <SharedTooltipTrigger
              render={
                <button
                  type="button"
                  className="flex min-w-0 cursor-pointer items-center"
                  aria-pressed={active}
                  onClick={() => activate(threadRef, path)}
                />
              }
              label={path}
            >
              <span className="truncate">{title}</span>
            </SharedTooltipTrigger>
          </div>
        );
      })}
    </div>
  );
}
