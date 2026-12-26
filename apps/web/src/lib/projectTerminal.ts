// t4code: one terminal drawer per project (a bot's home is a project), shared by all its chats.
import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { ProjectId } from "@t3tools/contracts/baseSchemas";
import { type ScopedProjectRef, type ScopedThreadRef } from "@t3tools/contracts/environment";
import {
  PROJECT_TERMINAL_THREAD_PREFIX,
  projectTerminalThreadId,
} from "@t3tools/contracts/terminal";

import { useComposerDraftStore } from "../composerDraftStore";
import { readThreadShell } from "../state/entities";

/** The ref a project's drawer terminals, UI state and focus requests are kept under. */
export const projectTerminalRef = (project: ScopedProjectRef): ScopedThreadRef =>
  scopeThreadRef(project.environmentId, projectTerminalThreadId(project.projectId));

/** The project a drawer ref stands for; null for a real thread. */
export const terminalRefProject = (ref: ScopedThreadRef | null): ScopedProjectRef | null =>
  ref?.threadId.startsWith(PROJECT_TERMINAL_THREAD_PREFIX)
    ? scopeProjectRef(
        ref.environmentId,
        ProjectId.make(ref.threadId.slice(PROJECT_TERMINAL_THREAD_PREFIX.length)),
      )
    : null;

/** The drawer a thread shows, read at call time. A thread not loaded yet stands for itself. */
export function readDrawerTerminalRef(threadRef: ScopedThreadRef): ScopedThreadRef {
  const thread =
    readThreadShell(threadRef) ?? useComposerDraftStore.getState().getDraftThreadByRef(threadRef);
  return thread
    ? projectTerminalRef(scopeProjectRef(threadRef.environmentId, thread.projectId))
    : threadRef;
}
