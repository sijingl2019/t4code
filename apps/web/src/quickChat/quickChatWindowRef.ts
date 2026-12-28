import type { ScopedThreadRef } from "@t3tools/contracts/environment";

/**
 * t4code: the floating quick chat's window and chat. Apart from the store, so code the store
 * depends on can ask about the window without an import cycle.
 */
export const quickChatWindowRef: { window: Window | null; threadRef: ScopedThreadRef | null } = {
  window: null,
  threadRef: null,
};

export function focusedQuickChatWindow(): Window | undefined {
  const { window: view } = quickChatWindowRef;
  return view !== null && view.document.hasFocus() ? view : undefined;
}

export function isQuickChatFocused(threadRef: ScopedThreadRef): boolean {
  return (
    quickChatWindowRef.threadRef?.threadId === threadRef.threadId &&
    quickChatWindowRef.threadRef.environmentId === threadRef.environmentId &&
    focusedQuickChatWindow() !== undefined
  );
}
