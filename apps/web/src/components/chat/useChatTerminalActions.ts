import { useMessages, msg } from "gt-react";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";

import type {
  EnvironmentProject,
  EnvironmentThreadShell,
} from "@t3tools/client-runtime/state/shell";
import { type Dispatch } from "react";
import type { ComposerHandleRef } from "../../composerHandleContext";
import { selectThreadTerminalUiState } from "../../terminalUiStateStore";
import { useStableCallback } from "../../hooks/useStableCallback";
import { useThreadTerminalActions } from "../terminal/useThreadTerminalActions";
import { rememberTerminalRelaunch } from "../terminal/terminalRelaunch";
import { getTerminalLabel } from "@t3tools/shared/terminalLabelsCopy";
import { AuthTerminalReadScope, AuthTerminalOperateScope } from "@t3tools/contracts/auth";
import type { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { ProjectScript } from "@t3tools/contracts/project";
import { projectScriptCwd, projectScriptTerminalInput } from "@t3tools/shared/projectScripts";
import { type SetStateAction } from "react";
import {
  isAtomCommandInterrupted,
  squashAtomCommandFailure,
} from "@t3tools/client-runtime/state/runtime";
import { MAX_TERMINALS_PER_GROUP } from "../../types";
import {
  selectThreadRightPanelState,
  type RightPanelSurface,
  startPanelOpen,
  useRightPanelStore,
} from "../../rightPanelStore";
import { openUrlInPreview } from "../../browser/openFileInPreview";
import { isPreviewAvailableFor } from "../../browser/previewRuntime";
import { resolveDiscoveredServerUrl } from "../../browser/browserTargetResolver";
import { stackedThreadToast, toastManager } from "../ui/toast";
import { cycleThreadTerminal } from "../../lib/cycleThreadTerminal";
import { requestWorkspaceFocus } from "../../lib/workspaceFocus";
import { uncoverTerminalDrawer } from "../../lib/revealThreadTerminal";
import { readRightPanelSheetLayout } from "../../hooks/useRightPanelSheetLayout";
import { useOwnerWindow } from "~/lib/ownerWindow";
import { confirmTerminalClose } from "../../lib/terminalCloseConfirm";
import { findReusableProjectScriptTerminal } from "../../lib/projectScriptTerminal";
import {
  actionTerminalId, // t4code
  checkoutActionId,
  findActionTerminal,
  forgetActionTerminal,
  rememberActionTerminal,
} from "../../lib/actionTerminal";
import { closingTerminalIds } from "../terminal/closingTerminals";
import { type TerminalContextSelection } from "../../lib/terminalContext";
import {
  focusActiveDrawerTerminal,
  focusActivePanelTerminal,
  focusTerminal,
} from "../../lib/terminalFocus";
import { useTerminalUiStateStore } from "../../terminalUiStateStore";
import {
  LAST_INVOKED_SCRIPT_BY_PROJECT_KEY,
  LastInvokedScriptByProjectSchema,
  makeThreadErrorSetter,
} from "../ChatView.logic";
import { useLocalStorage } from "~/hooks/useLocalStorage";
import { previewEnvironment } from "../../state/preview";
import { readEnvironmentScope } from "../../state/session";
import { useAtomCommand } from "../../state/use-atom-command";
import type { ChatShortcutCommands } from "./useChatShortcuts";
const SCRIPT_TERMINAL_COLS = 120;
const SCRIPT_TERMINAL_ROWS = 30;

export interface TerminalLaunchContext {
  threadId: ThreadId;
  cwd: string;
  worktreePath: string | null;
}

interface ChatTerminalActionsInput {
  readonly environmentId: EnvironmentId;
  readonly composerRef: ComposerHandleRef;
  readonly terminalUiState: ReturnType<typeof selectThreadTerminalUiState>;
  readonly activeThread: EnvironmentThreadShell | undefined;
  readonly activeThreadId: ThreadId | null;
  readonly activeThreadRef: ScopedThreadRef | null;
  /** t4code: the project's drawer; `terminalUiState` and the session lists below are its own. */
  readonly drawerRef: ScopedThreadRef | null;
  readonly drawerTerminalLabelsById: ReadonlyMap<string, string>;
  readonly activeProject: EnvironmentProject | null;
  readonly activeRightPanelSurface: RightPanelSurface | null;
  readonly runningTerminalIds: ReadonlyArray<string>;
  readonly activeServerOrderedTerminalIds: ReadonlyArray<string>;
  readonly activeTerminalLabelsById: ReadonlyMap<string, string>;
  readonly panelTerminalIds: ReadonlySet<string>;
  readonly canReuseTerminal: boolean;
  readonly gitCwd: string | null;
  readonly setTerminalUiLaunchContext: Dispatch<SetStateAction<TerminalLaunchContext | null>>;
  readonly setThreadError: ReturnType<typeof makeThreadErrorSetter>;
}

/**
 * The thread's terminals: the drawer's and the right panel's, and project scripts and chat
 * code blocks, which run in a reused or new drawer terminal.
 */
export function useChatTerminalActions(input: ChatTerminalActionsInput) {
  const m = useMessages();
  const view = useOwnerWindow();
  const {
    environmentId,
    composerRef,
    terminalUiState,
    activeThread,
    activeThreadId,
    activeThreadRef,
    drawerRef,
    drawerTerminalLabelsById,
    activeProject,
    activeRightPanelSurface,
    runningTerminalIds,
    activeServerOrderedTerminalIds,
    activeTerminalLabelsById,
    panelTerminalIds,
    canReuseTerminal,
    gitCwd,
    setTerminalUiLaunchContext,
    setThreadError,
  } = input;
  const openPreview = useAtomCommand(previewEnvironment.open, { reportFailure: false });

  const hasTerminalWriteAccess = () =>
    readEnvironmentScope(environmentId, AuthTerminalOperateScope);
  const [lastInvokedScriptByProjectId, setLastInvokedScriptByProjectId] = useLocalStorage(
    LAST_INVOKED_SCRIPT_BY_PROJECT_KEY,
    {},
    LastInvokedScriptByProjectSchema,
  );
  const storeSetTerminalOpen = useTerminalUiStateStore((s) => s.setTerminalOpen);
  const storeEnsureTerminal = useTerminalUiStateStore((state) => state.ensureTerminal);
  const storeSplitTerminal = useTerminalUiStateStore((s) => s.splitTerminal);
  const storeSplitTerminalVertical = useTerminalUiStateStore((s) => s.splitTerminalVertical);
  const storeNewTerminal = useTerminalUiStateStore((s) => s.newTerminal);
  const storeCloseTerminal = useTerminalUiStateStore((s) => s.closeTerminal);
  const terminalActions = useThreadTerminalActions(activeThreadRef);
  // t4code: the shared drawer starts new terminals in the open chat's checkout.
  const drawerActions = useThreadTerminalActions(drawerRef);
  const activeWorktreePath = activeThread?.worktreePath ?? null;
  const drawerLocation = activeProject
    ? {
        cwd: projectScriptCwd({
          project: { cwd: activeProject.workspaceRoot },
          worktreePath: activeWorktreePath,
        }),
        worktreePath: activeWorktreePath,
      }
    : null;

  const activeTerminalGroup =
    terminalUiState.terminalGroups.find(
      (group) => group.id === terminalUiState.activeTerminalGroupId,
    ) ??
    terminalUiState.terminalGroups.find((group) =>
      group.terminalIds.includes(terminalUiState.activeTerminalId),
    ) ??
    null;
  const hasReachedSplitLimit =
    (activeTerminalGroup?.terminalIds.length ?? 0) >= MAX_TERMINALS_PER_GROUP;
  /*__HOOK__*/
  const addTerminalContextToDraft = (selection: TerminalContextSelection) => {
    composerRef.current?.addTerminalContext(selection);
  };
  const addTerminalContextToDraftStable = useStableCallback(addTerminalContextToDraft);
  const setTerminalOpen = (open: boolean) => {
    if (!drawerRef) return;
    storeSetTerminalOpen(drawerRef, open);
    focusActiveDrawerTerminal(drawerRef);
  };
  const setTerminalOpenStable = useStableCallback(setTerminalOpen);
  const uncoverDrawer = () => {
    if (
      !activeThreadRef ||
      !uncoverTerminalDrawer(activeThreadRef, { sheetLayout: readRightPanelSheetLayout(view) })
    )
      return false;
    // A closing sheet hands focus back to the message box, which drops the terminal's own waiting
    // request while the drawer still loads.
    requestWorkspaceFocus(
      { area: "terminal", selector: "[data-active-terminal] textarea" },
      view.document,
    );
    return true;
  };
  const toggleTerminalVisibility = () => {
    if (!drawerRef) return;
    const nextOpen = !terminalUiState.terminalOpen;
    if (
      nextOpen &&
      !readEnvironmentScope(environmentId, AuthTerminalReadScope) &&
      !hasTerminalWriteAccess()
    )
      return;
    // An open drawer behind the panel is shown, not closed unseen.
    if (uncoverDrawer() && !nextOpen) {
      focusActiveDrawerTerminal(activeThreadRef);
      return;
    }
    if (nextOpen && hasTerminalWriteAccess() && terminalUiState.terminalIds.length === 0) {
      // Server-created setup terminals exist before this client's drawer mounts.
      // Reuse them before allocating a shell from the still-empty UI state.
      // The server lists a closing terminal until its close finishes, which would end the reopen.
      const closingIds = new Set(closingTerminalIds(drawerRef));
      const isReusable = (id: string) => !panelTerminalIds.has(id) && !closingIds.has(id);
      const existingTerminalId =
        runningTerminalIds.find(isReusable) ?? activeServerOrderedTerminalIds.find(isReusable);
      if (existingTerminalId !== undefined) {
        storeEnsureTerminal(drawerRef, existingTerminalId, { open: true, active: true });
        focusActiveDrawerTerminal(drawerRef);
        return;
      }
      void drawerActions.launchTerminal({
        location: drawerLocation,
        place: (terminalId) => storeEnsureTerminal(drawerRef, terminalId, { open: true }),
      })?.result;
      focusActiveDrawerTerminal(drawerRef);
      return;
    }
    setTerminalOpen(nextOpen);
  };
  const toggleTerminalVisibilityStable = useStableCallback(toggleTerminalVisibility);
  const splitTerminal = (direction: "horizontal" | "vertical" = "horizontal") => {
    if (!drawerRef || hasReachedSplitLimit) return;
    const launched = drawerActions.launchTerminal({
      location: drawerLocation,
      place: (terminalId) =>
        direction === "vertical"
          ? storeSplitTerminalVertical(drawerRef, terminalId)
          : storeSplitTerminal(drawerRef, terminalId),
    });
    if (!launched) return;
    focusTerminal(drawerRef, launched.terminalId);
    void launched.result;
  };
  const splitTerminalStable = useStableCallback(splitTerminal);
  const createNewTerminal = () => {
    if (!drawerRef) return;
    const launched = drawerActions.launchTerminal({
      location: drawerLocation,
      place: (terminalId) => storeNewTerminal(drawerRef, terminalId),
    });
    if (!launched) return;
    focusTerminal(drawerRef, launched.terminalId);
    void launched.result;
  };
  const createNewTerminalStable = useStableCallback(createNewTerminal);
  const closeTerminal = (terminalId: string) => {
    if (!hasTerminalWriteAccess() || !drawerRef) return;
    drawerActions.closeTerminalSession(terminalId, drawerRef);
    storeCloseTerminal(drawerRef, terminalId);
    focusActiveDrawerTerminal(drawerRef);
  };
  const runProjectScript = async (
    script: ProjectScript,
    options?: {
      cwd?: string;
      env?: Record<string, string>;
      worktreePath?: string | null;
      reuseActionTerminal?: boolean;
      rememberAsLastInvoked?: boolean;
      shellHistory?: "preserve" | "suppress";
    },
  ) => {
    if (!hasTerminalWriteAccess() || !activeThreadId || !activeProject || !activeThread) return;
    if (options?.rememberAsLastInvoked !== false) {
      setLastInvokedScriptByProjectId((current) => {
        if (current[activeProject.id] === script.id) return current;
        return { ...current, [activeProject.id]: script.id };
      });
    }
    const targetWorktreePath = options?.worktreePath ?? activeThread.worktreePath ?? null;
    const actionId = checkoutActionId(script.id, targetWorktreePath); // t4code
    const targetCwd = options?.cwd ?? gitCwd ?? activeProject.workspaceRoot;
    const reuseActionTerminal =
      options?.reuseActionTerminal ?? options?.rememberAsLastInvoked !== false;
    const drawerTerminalIds = [
      ...new Set([...terminalUiState.terminalIds, ...activeServerOrderedTerminalIds]),
    ];
    const pendingClosingTerminalIds = drawerRef ? closingTerminalIds(drawerRef) : [];
    // t4code: an Action's own terminal is reused by id from the drawer UI state, so it does not
    // wait for the server session list (a refresh of that list used to open a second terminal).
    const remembered = drawerRef ? actionTerminalId(drawerRef, actionId) : null;
    const ownedTerminalId =
      reuseActionTerminal && drawerRef
        ? findActionTerminal({
            target: drawerRef,
            actionId,
            drawerTerminalIds,
            panelTerminalIds,
            closingTerminalIds: pendingClosingTerminalIds,
          })
        : null;
    // t4code: temporary diagnostic for "Action opened a second terminal".
    if (reuseActionTerminal && remembered !== null && ownedTerminalId === null)
      console.warn("[t4code] action terminal not reused", {
        remembered,
        drawerTerminalIds,
        panelTerminalIds: [...panelTerminalIds],
        closing: pendingClosingTerminalIds,
      });
    const reusableTerminalId =
      ownedTerminalId ??
      (reuseActionTerminal ||
      script.stopOnSettle ||
      !canReuseTerminal ||
      !readEnvironmentScope(environmentId, AuthTerminalReadScope)
        ? null
        : findReusableProjectScriptTerminal({
            // Server sessions cover drawer terminals this client has not opened yet, such as a
            // worktree setup shell; the helper drops the panel-owned ones.
            drawerTerminalIds,
            activeTerminalId: terminalUiState.activeTerminalId,
            panelTerminalIds,
            runningTerminalIds,
            closingTerminalIds: pendingClosingTerminalIds,
          }));

    setTerminalUiLaunchContext({
      threadId: activeThreadId,
      cwd: targetCwd,
      worktreePath: targetWorktreePath,
    });
    if (!drawerRef) {
      return;
    }

    const openPanel = startPanelOpen();
    const launched = drawerActions.launchTerminal({
      // The drawer opens with the target already placed: opening it empty would claim
      // DEFAULT_THREAD_TERMINAL_ID, which a right-panel terminal may already own.
      // t4code: a new script terminal gets its own tab, never a split beside another.
      place: (terminalId) =>
        reusableTerminalId === null
          ? storeNewTerminal(drawerRef, terminalId)
          : storeEnsureTerminal(drawerRef, terminalId, { open: true }),
      ...(reusableTerminalId === null
        ? { size: { cols: SCRIPT_TERMINAL_COLS, rows: SCRIPT_TERMINAL_ROWS } }
        : { terminalId: reusableTerminalId }),
      location: { cwd: targetCwd, worktreePath: targetWorktreePath },
      stopOnSettle: script.stopOnSettle ?? false,
      ...(ownedTerminalId ? { restart: true } : {}),
      ...(options?.env ? { extraEnv: options.env } : {}),
    });
    if (!launched) return;
    uncoverDrawer();
    const targetTerminalId = launched.terminalId;
    if (reuseActionTerminal) {
      rememberActionTerminal(drawerRef, actionId, targetTerminalId);
    }
    focusTerminal(drawerRef, targetTerminalId);
    const reportFailure = (error?: unknown) =>
      setThreadError(
        activeThreadId,
        thrownErrorMessage(error, m) ?? m(msg`Failed to run script "${{ name: script.name }}".`),
      );
    const openResult = await launched.result;
    if (openResult._tag === "Failure") {
      if (reuseActionTerminal) forgetActionTerminal(drawerRef, actionId);
      if (!isAtomCommandInterrupted(openResult))
        reportFailure(squashAtomCommandFailure(openResult));
      return;
    }

    const scriptInput =
      options?.shellHistory === "preserve"
        ? `${script.command}\r`
        : projectScriptTerminalInput(script.command);
    const writeResult = await drawerActions.writeToTerminal(
      targetTerminalId,
      scriptInput,
      reportFailure,
    );
    if (!writeResult) return;
    // t4code: Restart in the terminal sidebar runs this again.
    rememberTerminalRelaunch(drawerRef, targetTerminalId, {
      input: scriptInput,
      location: { cwd: targetCwd, worktreePath: targetWorktreePath },
      ...(options?.env ? { extraEnv: options.env } : {}),
      stopOnSettle: script.stopOnSettle ?? false,
    });
    if (writeResult._tag === "Failure") {
      if (!isAtomCommandInterrupted(writeResult))
        reportFailure(squashAtomCommandFailure(writeResult));
      return;
    }
    if (
      script.autoOpenPreview &&
      script.previewUrl &&
      activeThreadRef &&
      isPreviewAvailableFor(activeThreadRef.environmentId)
    ) {
      const previewResult = await openUrlInPreview({
        threadRef: activeThreadRef,
        url: resolveDiscoveredServerUrl(activeThreadRef.environmentId, script.previewUrl),
        openPreview,
        openPanel,
      });
      if (previewResult._tag === "Failure" && !isAtomCommandInterrupted(previewResult)) {
        const error = squashAtomCommandFailure(previewResult);
        toastManager.add(
          stackedThreadToast({
            type: "error",
            title: m(msg("Could not open preview")),
            description: thrownErrorMessage(error, m) ?? m(msg("An unexpected error occurred.")),
          }),
        );
      }
    }
  };
  const runProjectScriptStable = useStableCallback(runProjectScript);

  const runShellCommand = (command: string) => {
    void runProjectScript(
      {
        id: "chat-code-block",
        name: m(msg("Chat code block")),
        command,
        icon: "play",
        runOnWorktreeCreate: false,
      },
      { rememberAsLastInvoked: false, shellHistory: "preserve" },
    );
  };
  const runShellCommandStable = useStableCallback(runShellCommand);
  const addTerminalSurface = () => {
    if (!activeThreadRef) return;
    const launched = terminalActions.launchTerminal({
      place: (terminalId) =>
        useRightPanelStore.getState().openTerminal(activeThreadRef, terminalId),
    });
    if (!launched) return;
    focusTerminal(activeThreadRef, launched.terminalId);
    void launched.result;
  };
  const addTerminalSurfaceStable = useStableCallback(addTerminalSurface);
  const splitPanelTerminal = (direction: "horizontal" | "vertical" = "horizontal") => {
    if (
      !activeThreadRef ||
      activeRightPanelSurface?.kind !== "terminal" ||
      activeRightPanelSurface.terminalIds.length >= MAX_TERMINALS_PER_GROUP
    ) {
      return;
    }
    const surfaceId = activeRightPanelSurface.id;
    const launched = terminalActions.launchTerminal({
      place: (terminalId) =>
        useRightPanelStore
          .getState()
          .splitTerminal(activeThreadRef, surfaceId, terminalId, direction),
    });
    if (!launched) return;
    focusTerminal(activeThreadRef, launched.terminalId);
    void launched.result;
  };
  const splitPanelTerminalStable = useStableCallback(splitPanelTerminal);
  const splitPanelTerminalVertical = () => {
    splitPanelTerminal("vertical");
  };
  const splitPanelTerminalVerticalStable = useStableCallback(splitPanelTerminalVertical);
  const activatePanelTerminal = (terminalId: string) => {
    if (!activeThreadRef || activeRightPanelSurface?.kind !== "terminal") return;
    useRightPanelStore
      .getState()
      .activateTerminal(activeThreadRef, activeRightPanelSurface.id, terminalId);
    focusTerminal(activeThreadRef, terminalId);
  };
  const activatePanelTerminalStable = useStableCallback(activatePanelTerminal);
  const closePanelTerminal = (terminalId: string, target = activeThreadRef) => {
    if (!target || !readEnvironmentScope(target.environmentId, AuthTerminalOperateScope)) return;
    const store = useRightPanelStore.getState();
    const surface = selectThreadRightPanelState(store.byThreadKey, target).surfaces.find(
      (entry) => entry.kind === "terminal" && entry.terminalIds.includes(terminalId),
    );
    if (!surface) return;
    terminalActions.closeTerminalSession(terminalId, target);
    storeCloseTerminal(target, terminalId);
    store.closeTerminal(target, surface.id, terminalId);
    focusActivePanelTerminal(target);
  };
  const closePanelTerminalStable = useStableCallback(closePanelTerminal);
  const requestCloseTerminal = (terminalId: string) => {
    if (!hasTerminalWriteAccess()) return;
    const label = drawerTerminalLabelsById.get(terminalId) ?? getTerminalLabel(terminalId, m);
    void confirmTerminalClose([label], view).then((confirmed) => {
      if (confirmed && readEnvironmentScope(environmentId, AuthTerminalOperateScope)) {
        closeTerminal(terminalId);
      }
    });
  };
  const requestCloseTerminalStable = useStableCallback(requestCloseTerminal);
  const requestClosePanelTerminal = (terminalId: string) => {
    if (!hasTerminalWriteAccess()) return;
    const label = activeTerminalLabelsById.get(terminalId) ?? getTerminalLabel(terminalId, m);
    void confirmTerminalClose([label], view).then((confirmed) => {
      if (confirmed && readEnvironmentScope(environmentId, AuthTerminalOperateScope)) {
        closePanelTerminal(terminalId);
      }
    });
  };
  const requestClosePanelTerminalStable = useStableCallback(requestClosePanelTerminal);
  const openTerminalIfClosed = () => {
    uncoverDrawer();
    if (!terminalUiState.terminalOpen) setTerminalOpen(true);
  };
  // A focused right-panel terminal takes the split/new/close chords; otherwise they act on the drawer.
  const shortcuts = {
    "terminal.toggle": () => {
      if (
        !terminalUiState.terminalOpen &&
        !readEnvironmentScope(environmentId, AuthTerminalReadScope) &&
        !hasTerminalWriteAccess()
      )
        return false;
      toggleTerminalVisibility();
    },
    "terminal.previous": ({ terminalFocusOwner }) => {
      if (!activeThreadRef || !terminalFocusOwner) return false;
      return cycleThreadTerminal(
        terminalFocusOwner === "drawer" && drawerRef ? drawerRef : activeThreadRef,
        terminalFocusOwner,
        "previous",
      );
    },
    "terminal.next": ({ terminalFocusOwner }) => {
      if (!activeThreadRef || !terminalFocusOwner) return false;
      return cycleThreadTerminal(
        terminalFocusOwner === "drawer" && drawerRef ? drawerRef : activeThreadRef,
        terminalFocusOwner,
        "next",
      );
    },
    "terminal.split": ({ terminalFocusOwner }) => {
      if (!hasTerminalWriteAccess()) return false;
      if (terminalFocusOwner === "right-panel") return void splitPanelTerminal();
      openTerminalIfClosed();
      splitTerminal();
    },
    "terminal.splitVertical": ({ terminalFocusOwner }) => {
      if (!hasTerminalWriteAccess()) return false;
      if (terminalFocusOwner === "right-panel") return void splitPanelTerminal("vertical");
      openTerminalIfClosed();
      splitTerminal("vertical");
    },
    "terminal.close": ({ terminalFocusOwner }) => {
      if (!hasTerminalWriteAccess()) return false;
      if (terminalFocusOwner === "right-panel" && activeRightPanelSurface?.kind === "terminal") {
        requestClosePanelTerminal(activeRightPanelSurface.activeTerminalId);
        return;
      }
      if (terminalUiState.terminalOpen) requestCloseTerminal(terminalUiState.activeTerminalId);
    },
    "terminal.new": ({ terminalFocusOwner }) => {
      if (!hasTerminalWriteAccess()) return false;
      if (terminalFocusOwner === "right-panel") return void addTerminalSurface();
      openTerminalIfClosed();
      createNewTerminal();
    },
  } satisfies ChatShortcutCommands;
  return {
    shortcuts,
    activatePanelTerminalStable,
    addTerminalContextToDraftStable,
    addTerminalSurfaceStable,
    closePanelTerminalStable,
    createNewTerminalStable,
    lastInvokedScriptByProjectId,
    requestClosePanelTerminalStable,
    requestCloseTerminalStable,
    runProjectScriptStable,
    runShellCommandStable,
    setTerminalOpenStable,
    splitPanelTerminalStable,
    splitPanelTerminalVerticalStable,
    splitTerminalStable,
    toggleTerminalVisibilityStable,
  };
}
