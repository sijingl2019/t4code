import type { ScopedThreadRef } from "@t3tools/contracts/environment";

// t4code: persisted like the drawer's tabs, so a rerun after a reload still finds its terminal.
const STORAGE_KEY = "t4code:action-terminals:v1";
const readStored = (): Array<[string, string]> => {
  try {
    return Object.entries(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}"));
  } catch {
    return [];
  }
};
const actionTerminalIds = new Map<string, string>(readStored());
const persist = () => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(actionTerminalIds)));
  } catch {
    // Unavailable storage only costs reuse after a reload.
  }
};

/** The drawer is shared by the project's threads, so each worktree runs its own copy of an Action. */
export const checkoutActionId = (actionId: string, worktreePath: string | null | undefined) =>
  worktreePath ? `${actionId}@${worktreePath}` : actionId;

const actionKey = (target: ScopedThreadRef, actionId: string) =>
  JSON.stringify([target.environmentId, target.threadId, actionId]);

/** Remember the drawer terminal owned by an Action, so rerunning it can replace the process. */
export function rememberActionTerminal(
  target: ScopedThreadRef,
  actionId: string,
  terminalId: string,
) {
  actionTerminalIds.set(actionKey(target, actionId), terminalId);
  persist();
}

export function forgetActionTerminal(target: ScopedThreadRef, actionId: string) {
  actionTerminalIds.delete(actionKey(target, actionId));
  persist();
}

// t4code: ids are reused, so a closed terminal must not stay owned by its Action.
export function forgetClosedActionTerminal(target: ScopedThreadRef, terminalId: string) {
  for (const [key, ownedId] of actionTerminalIds) {
    const [environmentId, threadId] = JSON.parse(key);
    if (
      ownedId === terminalId &&
      environmentId === target.environmentId &&
      threadId === target.threadId
    ) {
      actionTerminalIds.delete(key);
    }
  }
  persist();
}

// t4code: the Actions menu marks an action running while its terminal runs a process.
export const actionTerminalId = (target: ScopedThreadRef, actionId: string) =>
  actionTerminalIds.get(actionKey(target, actionId)) ?? null;

export function findActionTerminal(input: {
  readonly target: ScopedThreadRef;
  readonly actionId: string;
  readonly drawerTerminalIds: ReadonlyArray<string>;
  readonly panelTerminalIds: ReadonlySet<string>;
  readonly closingTerminalIds: ReadonlyArray<string>;
}): string | null {
  const key = actionKey(input.target, input.actionId);
  const terminalId = actionTerminalIds.get(key);
  if (terminalId === undefined) return null;
  if (
    !input.drawerTerminalIds.includes(terminalId) ||
    input.panelTerminalIds.has(terminalId) ||
    input.closingTerminalIds.includes(terminalId)
  ) {
    actionTerminalIds.delete(key);
    persist();
    return null;
  }
  return terminalId;
}
