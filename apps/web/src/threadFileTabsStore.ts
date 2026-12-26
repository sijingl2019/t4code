import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { create } from "zustand";

/** t4code: files opened from the Files panel, shown as tabs after the thread title. `active: null` shows the chat. */
export interface ThreadFileTabs {
  readonly paths: readonly string[];
  readonly active: string | null;
  /** Bumped on every open so re-opening an already open file reveals it again. */
  readonly revealRequestId: number;
}

const EMPTY: ThreadFileTabs = { paths: [], active: null, revealRequestId: 0 };

interface ThreadFileTabsStore {
  byThreadKey: Record<string, ThreadFileTabs>;
  open: (ref: ScopedThreadRef, path: string) => void;
  activate: (ref: ScopedThreadRef, path: string | null) => void;
  close: (ref: ScopedThreadRef, path: string) => void;
}

// ponytail: session-only (not persisted); persist like rightPanelStore if tabs should survive restarts.
export const useThreadFileTabsStore = create<ThreadFileTabsStore>((set) => {
  const update = (ref: ScopedThreadRef, fn: (current: ThreadFileTabs) => ThreadFileTabs) =>
    set((state) => {
      const key = scopedThreadKey(ref);
      return { byThreadKey: { ...state.byThreadKey, [key]: fn(state.byThreadKey[key] ?? EMPTY) } };
    });
  return {
    byThreadKey: {},
    open: (ref, path) =>
      update(ref, (current) => ({
        paths: current.paths.includes(path) ? current.paths : [...current.paths, path],
        active: path,
        revealRequestId: current.revealRequestId + 1,
      })),
    activate: (ref, path) =>
      update(ref, (current) =>
        path === null || current.paths.includes(path) ? { ...current, active: path } : current,
      ),
    close: (ref, path) =>
      update(ref, (current) => {
        const index = current.paths.indexOf(path);
        if (index < 0) return current;
        const paths = current.paths.filter((entry) => entry !== path);
        const active =
          current.active !== path ? current.active : (paths[index] ?? paths[index - 1] ?? null);
        return { ...current, paths, active };
      }),
  };
});

export function useThreadFileTabs(ref: ScopedThreadRef | null): ThreadFileTabs {
  return useThreadFileTabsStore((state) =>
    ref === null ? EMPTY : (state.byThreadKey[scopedThreadKey(ref)] ?? EMPTY),
  );
}
