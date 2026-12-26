import type { ScopedThreadRef } from "@t3tools/contracts/environment";

import { selectThreadRightPanelState, useRightPanelStore } from "../rightPanelStore";
import { focusTerminalOnNavigation } from "./terminalFocus";

export function revealThreadTerminal(threadRef: ScopedThreadRef, terminalId: string) {
  const panels = useRightPanelStore.getState();
  const stored = selectThreadRightPanelState(panels.byThreadKey, threadRef);
  const surface = stored.surfaces.find(
    (surface) => surface.kind === "terminal" && surface.terminalIds.includes(terminalId),
  );
  if (surface) {
    panels.activateTerminal(threadRef, surface.id, terminalId);
    panels.activateSurface(threadRef, surface.id);
    focusTerminalOnNavigation(threadRef, terminalId);
    return;
  }
  // t4code: the drawer holds the project's terminals; a thread's own (worktree setup) go beside it.
  panels.openTerminal(threadRef, terminalId);
  focusTerminalOnNavigation(threadRef, terminalId);
}
